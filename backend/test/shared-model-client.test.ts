import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { SharedModelClient } from '../src/ai/shared-model-client';
import { responseFormat } from '../src/ai/model-request';
import type { UsageStore, GenerationUsage } from '../src/ai/usage-store';

const task = { prompt: 'test', input: { value: 1 }, format: responseFormat('answer', z.object({ answer: z.string() })), maxTokens: 10 };
function fixture(provider = 'openrouter') {
  const finishes: { status: string; usage?: GenerationUsage }[] = [];
  const store = {
    reserve: async () => ({ requestId: 'request', generationId: 'generation' }),
    sent: async () => {},
    finish: async (_request: string, _generation: string, status: string, usage?: GenerationUsage) => { finishes.push({ status, usage }); },
  } as unknown as UsageStore;
  return { finishes, client: new SharedModelClient(store, 'secret', 'salt', { ownerDaily: 5, subscriberDaily: 5, globalDaily: 40, globalMinute: 10 }, provider) };
}
test('shared client accounts provider usage and sends free-only model', async t => {
  const { finishes, client } = fixture();
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, 'z-ai/glm-5.3:free');
    assert.notEqual(body.user, 'owner');
    assert.equal(body.provider.require_parameters, true);
    assert.equal(body.provider.data_collection, 'deny');
    assert.equal(body.provider.allow_fallbacks, true);
    assert.equal(body.provider.zdr, true);
    assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0 });
    return Response.json({ id: 'provider-id', model: 'free-model', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0 }, choices: [{ finish_reason: 'stop', message: { content: '{"answer":"ok"}' } }] });
  });
  assert.deepEqual(await client.request('owner', 'key', task, new AbortController().signal), { answer: 'ok' });
  assert.equal(finishes[0].status, 'succeeded');
  assert.equal(finishes[0].usage?.cost, '0');
  assert.equal(finishes[0].usage?.totalTokens, 15);
});
test('Groq requests use its API and retain usage without inventing cost', async t => {
  const finishes: { status: string; usage?: GenerationUsage }[] = [];
  let reservedModel = '';
  const store = {
    reserve: async (_owner: string, _key: string, model: string) => { reservedModel = model; return { requestId: 'request', generationId: 'generation' }; },
    sent: async () => {},
    finish: async (_request: string, _generation: string, status: string, usage?: GenerationUsage) => { finishes.push({ status, usage }); },
  } as unknown as UsageStore;
  const client = new SharedModelClient(store, 'secret', 'salt', { ownerDaily: 5, subscriberDaily: 5, globalDaily: 40, globalMinute: 10 }, 'groq');
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(body.model, 'openai/gpt-oss-20b');
    assert.equal(body.reasoning_effort, 'low');
    assert.equal(body.provider, undefined);
    assert.equal(body.response_format.json_schema.strict, true);
    return Response.json({ id: 'groq-id', model: body.model, usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, choices: [{ finish_reason: 'stop', message: { content: '{"answer":"ok"}' } }] });
  });
  assert.deepEqual(await client.request('owner', 'key', task, new AbortController().signal), { answer: 'ok' });
  assert.equal(reservedModel, 'groq:openai/gpt-oss-20b');
  assert.equal(finishes[0].usage?.totalTokens, 15);
  assert.equal(finishes[0].usage?.cost, undefined);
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
test('free model rate limit is reported without leaking provider response', async t => {
  const { finishes, client } = fixture();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'provider detail', metadata: { limit_source: 'upstream_provider_shared_pool' } } }, { status: 429 }));
  await assert.rejects(client.request('owner', 'key', task, new AbortController().signal), /usage limit/);
  assert.equal(finishes[0].usage?.errorCategory, 'http_429_upstream_provider_shared_pool');
});

test('Groq failures keep specific categories without exposing provider text or retrying', async t => {
  const { client, finishes } = fixture('groq');
  const responses = [
    Response.json({error:{code:'json_validate_failed',message:'private detail'}},{status:400}),
    Response.json({error:{code:'context_length_exceeded',message:'private detail'}},{status:400}),
    Response.json({error:{code:'private detail',message:'private detail'}},{status:400}),
    Response.json({choices:[{finish_reason:'length',message:{content:'private detail'}}]}),
  ];
  const mock = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  for (const key of ['a','b','c','d']) {
    await assert.rejects(client.request('owner',key,task,new AbortController().signal),
      (e: Error) => !e.message.includes('private detail'));
  }
  assert.equal(mock.mock.callCount(),4);
  assert.deepEqual(finishes.map(f=>f.usage?.errorCategory), [
    'http_400_json_validation','http_400_context_limit','http_400_invalid_request','output_limit',
  ]);
});
