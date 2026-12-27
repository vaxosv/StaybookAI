import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { SharedModelClient } from '../src/assistant/model/shared-model-client';
import { responseFormat } from '../src/assistant/model/model-request';
import type { UsageStore, GenerationUsage } from '../src/assistant/usage/usage-store';

const task = { prompt: 'test', input: { value: 1 }, format: responseFormat('answer', z.object({ answer: z.string() })), maxTokens: 10 };
function fixture(key = 'secret') {
  const finishes: { status: string; usage?: GenerationUsage }[] = [];
  const reservedModels: string[] = [];
  const store = {
    reserve: async (_owner: string, _key: string, model: string) => {
      reservedModels.push(model);
      return { requestId: 'request', generationId: 'generation' };
    },
    sent: async () => {},
    finish: async (_request: string, _generation: string, status: string, usage?: GenerationUsage) => { finishes.push({ status, usage }); },
  } as unknown as UsageStore;
  return {
    finishes,
    reservedModels,
    client: new SharedModelClient(store, key, 'salt', { ownerDaily: 5, subscriberDaily: 5, globalDaily: 40, globalMinute: 10 }),
  };
}

test('Groq requests use its fixed API and retain usage without inventing cost', async t => {
  const { finishes, reservedModels, client } = fixture();
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(body.model, 'openai/gpt-oss-20b');
    assert.equal(body.max_completion_tokens, 10);
    assert.equal(body.reasoning_effort, 'low');
    assert.equal(body.provider, undefined);
    assert.equal(body.user, undefined);
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.response_format.json_schema.strict, true);
    return Response.json({ id: 'groq-id', model: body.model, usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, choices: [{ finish_reason: 'stop', message: { content: '{"answer":"ok"}' } }] });
  });
  assert.deepEqual(await client.request('owner', 'key', task, new AbortController().signal), { answer: 'ok' });
  assert.deepEqual(reservedModels, ['groq:openai/gpt-oss-20b']);
  assert.equal(finishes[0].status, 'succeeded');
  assert.equal(finishes[0].usage?.totalTokens, 15);
  assert.equal(finishes[0].usage?.cost, undefined);
});

test('missing Groq key rejects before reservation or fetch', async t => {
  const { reservedModels, client } = fixture('');
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('fetch must not be called');
  });
  await assert.rejects(client.request('owner', 'key', task, new AbortController().signal), /unavailable/);
  assert.equal(reservedModels.length, 0);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('missing usage stays unknown and failed network requests remain unresolved', async t => {
  const { finishes, client } = fixture();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"answer":"ok"}' } }] }));
  await client.request('owner', 'key', task, new AbortController().signal);
  assert.equal(finishes[0].usage?.cost, undefined);
  fetchMock.mock.mockImplementation(async () => { throw Error('network'); });
  await assert.rejects(client.request('owner', 'key2', task, new AbortController().signal));
  assert.equal(finishes[1].status, 'unknown');
});

test('nonzero provider cost prevents delivery and is recorded', async t => {
  const { finishes, client } = fixture();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ usage: { cost: 0.01 }, choices: [{ finish_reason: 'stop', message: { content: '{"answer":"ok"}' } }] }));
  await assert.rejects(client.request('owner', 'key', task, new AbortController().signal));
  assert.equal(finishes[0].status, 'failed');
  assert.equal(finishes[0].usage?.cost, '0.01');
});

test('invalid JSON is recorded as a failed generation with reported usage', async t => {
  const { finishes, client } = fixture();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ usage: { total_tokens: 3, cost: 0 }, choices: [{ finish_reason: 'stop', message: { content: 'not json' } }] }));
  await assert.rejects(client.request('owner', 'key', task, new AbortController().signal));
  assert.equal(finishes[0].status, 'failed');
  assert.equal(finishes[0].usage?.totalTokens, 3);
});

test('rate limit is reported without leaking provider response', async t => {
  const { finishes, client } = fixture();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'provider detail', metadata: { limit_source: 'upstream_provider_shared_pool' } } }, { status: 429 }));
  await assert.rejects(client.request('owner', 'key', task, new AbortController().signal), /usage limit/);
  assert.equal(finishes[0].usage?.errorCategory, 'http_429_rate_limit');
});

test('Groq failures keep specific categories without exposing provider text or retrying', async t => {
  const { client, finishes } = fixture();
  const responses = [
    Response.json({ error: { code: 'json_validate_failed', message: 'private detail' } }, { status: 400 }),
    Response.json({ error: { code: 'context_length_exceeded', message: 'private detail' } }, { status: 400 }),
    Response.json({ error: { code: 'private detail', message: 'private detail' } }, { status: 400 }),
    Response.json({ choices: [{ finish_reason: 'length', message: { content: 'private detail' } }] }),
  ];
  const mock = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  for (const key of ['a', 'b', 'c', 'd']) {
    await assert.rejects(client.request('owner', key, task, new AbortController().signal),
      (error: Error) => !error.message.includes('private detail'));
  }
  assert.equal(mock.mock.callCount(), 4);
  assert.deepEqual(finishes.map(finish => finish.usage?.errorCategory), [
    'http_400_json_validation', 'http_400_context_limit', 'http_400_invalid_request', 'output_limit',
  ]);
});
