import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Response as ExpressResponse } from 'express';
import { firstValueFrom, lastValueFrom, NEVER, of } from 'rxjs';
import { z } from 'zod';
import { ModelClient } from '../src/ai/model-client';
import { responseFormat } from '../src/ai/model-request';
import { readStream$ } from '../src/ai/providers/response-stream';
import { withClientDisconnect$ } from '../src/http/client-request';

const format = responseFormat('choose', z.strictObject({ route: z.string() }));

test('ChatGPT uses stateless Responses requests and rejects incomplete streams', async (t) => {
  const delta =
    'data: ' +
    JSON.stringify({ type: 'response.output_text.delta', delta: '{"route":"general"}' }) +
    '\n\n';
  await assert.rejects(lastValueFrom(readStream$(new Response(delta))));
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(request.stream, true);
    assert.equal(request.store, false);
    assert.equal(request.input[0].role, 'user');
    assert.equal(request.instructions, 'Rules');
    return new Response(delta + 'data: {"type":"response.completed"}\n\n');
  });
  const decision = await lastValueFrom(
    new ModelClient().request$({
      target: { provider: 'chatgpt', model: 'test', key: 'fake' },
      format,
      maxTokens: 512,
      prompt: 'Rules',
      input: { question: 'Explain margin' },
      signal: new AbortController().signal,
    }),
  );
  assert.deepEqual(decision, { route: 'general' });
});

test('disconnect and normal completion remove HTTP close listeners', async () => {
  const response = new EventEmitter() as ExpressResponse;
  let signal: AbortSignal | undefined;
  const subscription = withClientDisconnect$(response, (client) => {
    signal = client;
    return NEVER;
  }).subscribe();
  assert.equal(response.listenerCount('close'), 1);
  response.emit('close');
  assert.equal(signal?.aborted, true);
  subscription.unsubscribe();
  assert.equal(response.listenerCount('close'), 0);
  assert.equal(await firstValueFrom(withClientDisconnect$(response, () => of('done'))), 'done');
  assert.equal(response.listenerCount('close'), 0);
});

test('SSE completion survives split UTF-8, CRLF and multiple frames in a chunk', async () => {
  const text =
    'data: {"type":"response.created"}\r\n\r\n' +
    'data: {"type":"response.output_text.delta","delta":"გამარჯობა"}\r\n\r\n' +
    'data: {"type":"response.completed"}\r\n\r\n';
  const encoded = new TextEncoder().encode(text);
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < encoded.length; index += 3)
        controller.enqueue(encoded.slice(index, index + 3));
    },
    cancel() {
      cancelled = true;
    },
  });
  assert.equal(await lastValueFrom(readStream$(new Response(body))), 'გამარჯობა');
  // The reader closes even when the server keeps the HTTP stream open.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cancelled, true);
});

test('SSE errors and malformed events withhold partial output', async () => {
  for (const frame of [
    'data: {"type":"response.failed"}\n\n',
    'data: {"type":"response.incomplete"}\n\n',
    'data: {"type":"response.output_text.delta"}\n\n',
    'data: {bad json}\n\n',
    'data: {"type":"response.output_text.delta","delta":"partial"}\n\n',
  ]) {
    await assert.rejects(lastValueFrom(readStream$(new Response(frame))));
  }
});

test('provider subscription starts one request and teardown aborts its fetch signal', (t) => {
  let requests = 0;
  let signal: AbortSignal | undefined;
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    requests++;
    signal = init.signal ?? undefined;
    return new Promise<Response>(() => undefined);
  });
  const request$ = new ModelClient().request$({
    target: { provider: 'openrouter', model: 'mock', key: 'private' },
    format,
    maxTokens: 512,
    prompt: 'rules',
    input: { question: 'Explain margin', figures: undefined },
    signal: new AbortController().signal,
  });
  assert.equal(requests, 0);
  const subscription = request$.subscribe();
  assert.equal(requests, 1);
  subscription.unsubscribe();
  assert.equal(signal?.aborted, true);
});
