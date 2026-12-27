import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { of } from 'rxjs';
import { AssistantController } from '../src/assistant/assistant.controller';
import { AssistantService } from '../src/assistant/assistant.service';
import { SessionService } from '../src/auth/session.service';

test('assistant controller keeps its booking/assistant routes and header checks', async (t) => {
  let asked = 0;
  const activeSession = { user: { id: 'u', name: 'U' }, sessionMarker: 'marker', expires: Date.now() + 1e9 };
  const fakeSession = {
    lookup: () => activeSession,
    require: () => activeSession,
  };
  const fakeAssistant = {
    currentUsage: async () => ({ used: 0, limit: 10, resets: 'UTC' }),
    ask: () => {
      asked += 1;
      return of({ action: 'none', message: 'ok', data: '' });
    },
  };
  class AssistantTestModule {}
  Module({
    controllers: [AssistantController],
    providers: [
      { provide: SessionService, useValue: fakeSession },
      { provide: AssistantService, useValue: fakeAssistant },
    ],
  })(AssistantTestModule);
  const app = await NestFactory.create<NestExpressApplication>(AssistantTestModule, { logger: false });
  app.use(express.json());
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const address = app.getHttpServer().address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api`;
  const post = (headers: Record<string, string>, body: unknown) =>
    fetch(`${base}/booking/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  const usage = await fetch(`${base}/booking/assistant/usage`);
  assert.equal(usage.status, 200);
  assert.deepEqual(await usage.json(), { used: 0, limit: 10, resets: 'UTC' });

  const missingMarker = await post(
    { 'x-staybook-request': '9f3ea155-42e7-4c7b-bab4-54888b53b42d' },
    { message: 'hi' },
  );
  assert.equal(missingMarker.status, 400);
  assert.equal((await missingMarker.json() as { message: string }).message, 'Your session changed. Reload before sending.');

  const badRequestId = await post(
    { 'x-staybook-request': 'not-a-uuid', 'x-staybook-session': 'marker' },
    { message: 'hi' },
  );
  assert.equal(badRequestId.status, 400);
  assert.equal((await badRequestId.json() as { message: string }).message, 'A valid request ID is required.');

  const ok = await post(
    { 'x-staybook-request': '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'x-staybook-session': 'marker' },
    { message: 'hi' },
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { action: 'none', message: 'ok', data: '' });
  assert.equal(asked, 1);
});
