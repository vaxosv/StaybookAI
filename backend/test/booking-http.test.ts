import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { UnauthorizedException, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { SessionService } from '../src/auth/session.service';
import { BookingController } from '../src/booking/booking.controller';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';

test('property archive route requires the session and forwards the owner and id to the store', async (t) => {
  const calls: { owner: string; id: string }[] = [];
  let sessionsRequired = 0;
  const activeSession = {
    user: { id: 'owner-id', name: 'Owner' },
    sessionMarker: 'marker',
    expires: Date.now() + 1e9,
  };
  const fakeSession = {
    require: (req: { headers: Record<string, string | string[] | undefined> }) => {
      if (req.headers['x-test-auth'] !== 'ok') throw new UnauthorizedException('Sign in required.');
      sessionsRequired += 1;
      return activeSession;
    },
  };
  const fakeStore = {
    archiveProperty: async (owner: string, id: string) => {
      calls.push({ owner, id });
      return { ok: true };
    },
  };
  class BookingHttpTestModule {}
  Module({
    controllers: [BookingController],
    providers: [
      { provide: SessionService, useValue: fakeSession },
      { provide: PostgresBookingStore, useValue: fakeStore },
    ],
  })(BookingHttpTestModule);
  const app = await NestFactory.create<NestExpressApplication>(BookingHttpTestModule, {
    logger: false,
  });
  app.use(express.json());
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const address = app.getHttpServer().address() as { port: number };
  const post = (body: unknown, authenticated = true) =>
    fetch(`http://127.0.0.1:${address.port}/api/booking/property-archive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authenticated ? { 'x-test-auth': 'ok' } : {}),
      },
      body: JSON.stringify(body),
    });

  assert.equal((await post({ id: 'apartment-1' }, false)).status, 401);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ id: '' })).status, 400);
  const ok = await post({ id: 'apartment-1' });
  assert.equal(ok.status, 201);
  assert.deepEqual(await ok.json(), { ok: true });
  assert.deepEqual(calls, [{ owner: 'owner-id', id: 'apartment-1' }]);
  assert.equal(sessionsRequired, 1);
});
