import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { firstValueFrom, lastValueFrom } from 'rxjs';
import { httpRequest$ } from '../src/common/reactive/http-request';
import { readStream$ } from '../src/ai/providers/response-stream';

test('HTTP teardown and deadline cancel actual sockets after response headers', async (t) => {
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (request.url === '/json') response.write('{"incomplete":');
    else response.write('data: {"type":"response.created"}\n\n');
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;

  let closed: Promise<unknown> | undefined;
  const received = new Promise<void>((resolve) => {
    server.once('request', (_request, response) => {
      closed = once(response, 'close');
      resolve();
    });
  });
  let markBodyStarted!: () => void;
  const headersRead = new Promise<void>((resolve) => {
    markBodyStarted = resolve;
  });
  const subscription = httpRequest$(base + '/stream', {
    read: (response) => {
      markBodyStarted();
      return readStream$(response);
    },
  }).subscribe();
  await received;
  await headersRead;
  subscription.unsubscribe();
  await closed;

  await assert.rejects(
    lastValueFrom(
      httpRequest$(base + '/stream', {
        timeoutMs: 30,
        read: readStream$,
      }),
    ),
  );

  // fromFetch selector must retain ownership while Response.json() is pending.
  const controller = new AbortController();
  let markJsonStarted!: () => void;
  const bodyStarted = new Promise<void>((resolve) => {
    markJsonStarted = resolve;
  });
  const pending = firstValueFrom(
    httpRequest$(base + '/json', {
      signal: controller.signal,
      read: (response) => {
        markJsonStarted();
        return response.json();
      },
    }),
  );
  await bodyStarted;
  controller.abort();
  await assert.rejects(pending);
});
