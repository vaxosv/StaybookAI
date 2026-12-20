import { defer, map, Observable } from 'rxjs';
import { z } from 'zod';
import type { ModelPayload } from '../model-request';
import { providerFailure } from './provider-error';

export const openRouter = {
  url: 'https://openrouter.ai/api/v1/chat/completions',
  body: openRouterBody,
  read: readCompletion$,
};

function openRouterBody({ model, prompt, message, format, maxTokens }: ModelPayload) {
  return {
    model,
    messages: [{ role: 'system', content: prompt }, message],
    provider: { require_parameters: true, allow_fallbacks: false },
    response_format: { type: 'json_schema', json_schema: format },
    max_tokens: maxTokens,
  };
}

const completion = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.literal('stop'),
        message: z.object({ content: z.string() }),
      }),
    )
    .min(1),
});

function readCompletion$(response: Response): Observable<string> {
  return defer(() => response.json()).pipe(
    map((data) => {
      const result = completion.safeParse(data);
      if (!result.success) return providerFailure();
      return result.data.choices[0].message.content;
    }),
  );
}
