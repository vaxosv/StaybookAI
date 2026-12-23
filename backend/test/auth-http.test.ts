import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import session from 'express-session';
import type { PostgresStore } from '../src/auth/postgres-store';

test('local sign-in sets a session cookie and logout invalidates it over HTTP', async t => {
  const keys = ['LOCAL_PREVIEW', 'APP_ORIGIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_APP_ID'] as const;
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.LOCAL_PREVIEW = 'true';
  process.env.APP_ORIGIN = 'http://localhost:4200';
  for (const key of keys.slice(2)) delete process.env[key];

  const { AuthController } = await import('../src/auth/auth.controller');
  const { SessionService } = await import('../src/auth/session.service');
  const store = { login: async () => {}, subscription: async () => null } as unknown as PostgresStore;
  class AuthTestModule {}
  Module({ controllers: [AuthController], providers: [{ provide: SessionService, useValue: new SessionService(store) }] })(AuthTestModule);
  const app = await NestFactory.create<NestExpressApplication>(AuthTestModule, { logger: false });
  app.use(session({ secret: 'test-secret-'.repeat(4), resave: false, saveUninitialized: false }));
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const address = app.getHttpServer().address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api`;

  const login = await fetch(`${base}/auth/local`, { method: 'POST' });
  assert.equal(login.status, 201);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  assert.equal((await login.json() as { name: string }).name, 'Local guest');
  const current = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  assert.equal((await current.json() as { name: string }).name, 'Local guest');
  const logout = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(logout.status, 201);
  const after = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  assert.equal((await after.json() as { name: string | null }).name, null);
});
