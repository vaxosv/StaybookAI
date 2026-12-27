import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Response as ExpressResponse } from 'express';
import { firstValueFrom, NEVER, of } from 'rxjs';
import { withClientDisconnect$ } from '../src/common/http/client-disconnect';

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

