import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { z } from 'zod';
import { responseFormat } from '../src/assistant/model/model-request';
import type { UsageStore } from '../src/assistant/usage/usage-store';

test('model generation records usage without exporting private request or response content', async t => {
  const exporter = new InMemorySpanExporter();
  const processor = new SimpleSpanProcessor(exporter);
  const sdk = new NodeSDK({ spanProcessors: [processor] });
  sdk.start();
  t.after(async () => { await sdk.shutdown(); });
  const { SharedModelClient } = await import('../src/assistant/model/shared-model-client');
  const store = {
    reserve: async () => ({ requestId: 'request', generationId: 'generation' }),
    sent: async () => {},
    finish: async () => {},
  } as unknown as UsageStore;
  const client = new SharedModelClient(store, 'provider-secret', 'salt', { ownerDaily: 5, subscriberDaily: 5, globalDaily: 40, globalMinute: 10 });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ model: 'actual-model', usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0 }, choices: [{ finish_reason: 'stop', message: { content: '{"answer":"private-output"}' } }] }));
  await client.request('private-owner', 'key', { prompt: 'private-prompt', input: { booking: 'private-booking' }, format: responseFormat('answer', z.object({ answer: z.string() })), maxTokens: 20 }, new AbortController().signal);
  await processor.forceFlush();
  const spans = exporter.getFinishedSpans();
  assert.equal(spans.length, 1);
  assert.equal(spans[0].name, 'generate-assistant-response');
  const attrs = JSON.stringify(spans[0].attributes);
  assert.match(attrs, /actual-model/);
  assert.match(attrs, /input.*10/);
  for (const secret of ['private-owner', 'private-prompt', 'private-booking', 'private-output', 'provider-secret']) assert.ok(!attrs.includes(secret));
});
