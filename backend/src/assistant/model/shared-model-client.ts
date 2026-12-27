import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { propagateAttributes, startObservation } from '@langfuse/tracing';
import type { ModelTask } from './model-request';
import { UsageStore, type UsageLimits, type GenerationUsage } from '../usage/usage-store';

const usageSchema = z.object({
  prompt_tokens: z.number().int().nonnegative().optional(),
  completion_tokens: z.number().int().nonnegative().optional(),
  total_tokens: z.number().int().nonnegative().optional(),
  cost: z.number().nonnegative().optional(),
}).optional();
const completionSchema = z.object({
  id: z.string().min(1).optional(), model: z.string().min(1).optional(), usage: usageSchema,
  choices: z.array(z.object({ finish_reason: z.literal('stop'), message: z.object({ content: z.string() }) })).min(1),
});

// Only persist fixed categories. Provider messages can contain guest information.
function groqRejection(data: unknown) {
  const parsed = z.object({ error: z.object({
    code: z.string().nullish(), message: z.string().optional(),
  }) }).safeParse(data);
  const error = parsed.success ? parsed.data.error : undefined;
  const reason = error?.message?.toLowerCase() ?? '';
  if (error?.code === 'context_length_exceeded' || /context length|request too large/.test(reason))
    return 'context_limit';
  if (/max_completion_tokens|max_tokens|length limit/.test(reason)) return 'output_limit';
  if (error?.code === 'json_validate_failed' || /failed to generate json/.test(reason))
    return 'json_validation';
  if (/invalid schema|unsupported schema/.test(reason)) return 'schema';
  return 'invalid_request';
}

/** One business-owned Groq connection; never expose its key or select a fallback. */
export class SharedModelClient {
  constructor(private readonly usage: UsageStore, private readonly key: string, private readonly userSalt: string, private readonly limits: UsageLimits) {}

  async request(owner: string, idempotencyKey: string, task: ModelTask, signal: AbortSignal): Promise<unknown> {
    if (!Object.values(this.limits).every(value => Number.isSafeInteger(value) && value > 0)) throw new ServiceUnavailableException('AI usage limits are not configured.');
    if (!this.key || !this.userSalt) throw new ServiceUnavailableException('AI assistant is unavailable.');
    if (signal.aborted) throw new ServiceUnavailableException('The request was canceled.');
    const model = 'openai/gpt-oss-20b';
    const record = await this.usage.reserve(owner, idempotencyKey, 'groq:' + model, this.limits);
    const traceUser = createHmac('sha256', this.userSalt).update('staybook-langfuse-user:').update(owner).digest('hex');
    const generation = propagateAttributes({ userId: traceUser }, () => startObservation(
      'generate-assistant-response',
      { model, input: { task: task.format.name }, modelParameters: { max_tokens: task.maxTokens }, metadata: { feature: task.format.name, provider: 'groq' } },
      { asType: 'generation' },
    ));
    let sent = false;
    let settled = false;
    let reported: GenerationUsage | undefined;
    try {
      if (signal.aborted) {
        await this.usage.finish(record.requestId, record.generationId, 'canceled');
        settled = true;
        throw new ServiceUnavailableException('The request was canceled.');
      }
      await this.usage.sent(record.requestId, record.generationId);
      sent = true;
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(55_000)]),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.key },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: task.prompt }, { role: 'user', content: JSON.stringify(task.input) }],
          max_completion_tokens: task.maxTokens,
          reasoning_effort: 'low',
          response_format: { type: 'json_schema', json_schema: task.format },
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      const envelope = z.object({ id: z.string().min(1).optional(), model: z.string().min(1).optional(), usage: usageSchema }).safeParse(data);
      const u = envelope.success ? envelope.data.usage : undefined;
      reported = envelope.success ? {
        providerId: envelope.data.id, actualModel: envelope.data.model,
        inputTokens: u?.prompt_tokens, outputTokens: u?.completion_tokens,
        totalTokens: u?.total_tokens, cost: u?.cost === undefined ? undefined : String(u.cost),
      } : undefined;
      if (!response.ok) {
        const message = z.object({ error: z.object({ message: z.string().optional() }).optional() }).safeParse(data);
        const reason = message.success ? (message.data.error?.message ?? '').toLowerCase() : '';
        const category = response.status === 429 || reason.includes('rate limit') ? 'rate_limit' : reason.includes('privacy') || reason.includes('data policy') ? 'privacy' : reason.includes('no endpoints') ? 'no_compatible_endpoint' : 'provider';
        const groqReason = response.status === 400 ? groqRejection(data) : undefined;
        reported = { ...reported, errorCategory: 'http_' + response.status + '_' + (groqReason || category) };
      }
      const valid = completionSchema.safeParse(data);
      let value: unknown;
      let parsed = false;
      if (valid.success) {
        try { value = JSON.parse(valid.data.choices[0].message.content) as unknown; parsed = true; }
        catch { /* Account for the response even when the output is invalid. */ }
      }
      const success = response.ok && valid.success && parsed && (u?.cost === undefined || u.cost === 0);
      if (response.ok && !success) {
        const truncated = z.object({ choices: z.array(z.object({ finish_reason: z.string() })) })
          .safeParse(data).data?.choices[0]?.finish_reason === 'length';
        reported = { ...reported, errorCategory: truncated ? 'output_limit' : u?.cost ? 'nonzero_cost' : 'invalid_response' };
      }
      const usageDetails: Record<string, number> = {};
      if (u?.prompt_tokens !== undefined) usageDetails.input = u.prompt_tokens;
      if (u?.completion_tokens !== undefined) usageDetails.output = u.completion_tokens;
      if (u?.total_tokens !== undefined) usageDetails.total = u.total_tokens;
      generation.update({
        model: envelope.success ? envelope.data.model || model : model,
        usageDetails,
        ...(u?.cost !== undefined ? { costDetails: { total: u.cost } } : {}),
        output: { status: success ? 'succeeded' : 'failed' },
        ...(!success ? { level: 'ERROR' as const, statusMessage: reported?.errorCategory || 'Invalid or unsuccessful model response' } : {}),
      });
      await this.usage.finish(record.requestId, record.generationId, success ? 'succeeded' : 'failed', reported);
      settled = true;
      if (!success) {
        const category = reported?.errorCategory ?? '';
        if (response.status === 429)
          throw new BadGatewayException('The free AI service is busy or has reached its usage limit. Please try again later.');
        if (category.endsWith('context_limit'))
          throw new BadGatewayException('The conversation and records are too large for the assistant. Try a new conversation or use the booking form.');
        if (category.endsWith('output_limit') || category.endsWith('json_validation') || category === 'invalid_response')
          throw new BadGatewayException('The assistant could not finish a valid answer. Nothing was saved. Please rephrase your request as one action.');
        if (response.status === 400)
          throw new BadGatewayException('The AI provider rejected the request. Nothing was saved. You can still enter the details manually.');
        throw new BadGatewayException('The AI service could not complete this request. Please try again later.');
      }
      return value;
    } catch (error) {
      if (!settled) generation.update({ level: 'ERROR', statusMessage: signal.aborted ? 'Request canceled' : 'Model request failed', output: { status: signal.aborted ? 'canceled' : 'failed' } });
      if (!settled) await this.usage.finish(record.requestId, record.generationId, sent ? 'unknown' : 'failed', reported);
      if (error instanceof BadGatewayException || error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException('The AI service could not complete this request. Please try again later.');
    } finally {
      generation.end();
    }
  }
}
