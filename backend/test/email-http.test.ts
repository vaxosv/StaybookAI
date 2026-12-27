import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import session from 'express-session';

test('account email HTTP endpoints validate input, require auth, and verify without a session', async (t) => {
  const keys = [
    'LOCAL_PREVIEW', 'APP_ORIGIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN',
    'FIREBASE_APP_ID', 'PAYPAL_CHECKOUT_ENABLED', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET',
    'AMPLIFY_ENVIRONMENT_NAME', 'RESEND_API_KEY', 'EMAIL_FROM',
  ] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.LOCAL_PREVIEW = 'true';
  process.env.APP_ORIGIN = 'http://localhost:4200';
  for (const key of keys.slice(2)) delete process.env[key];
  process.env.RESEND_API_KEY = 're_test';
  process.env.EMAIL_FROM = 'Staybook <noreply@staybook.test>';

  const { AuthController } = await import('../src/auth/auth.controller');
  const { AccountController } = await import('../src/account/account.controller');
  const { AuthService } = await import('../src/auth/auth.service');
  const { FirebaseAuthService } = await import('../src/auth/firebase-auth.service');
  const { SessionService } = await import('../src/auth/session.service');
  const { AccountService } = await import('../src/account/account.service');
  const { EmailService } = await import('../src/email/email.service');
  const { AppConfigService } = await import('../src/config/app-config.service');
  const config = new AppConfigService();
  let state: { email: string | null; emailVerified: boolean } = { email: null, emailVerified: false };
  const store = {
    login: async () => {},
    accountEmail: async () => state,
    updateEmail: async (_id: string, email: string) => {
      state = { email, emailVerified: false };
      return { linkSent: true };
    },
    resendEmailVerification: async () => ({ linkSent: true as const }),
    verifyEmail: async (token: string) =>
      token === 'V'.repeat(43) ? (state = { email: state.email ?? 'owner@example.com', emailVerified: true }) : null,
  };
  const sessions = new SessionService();
  const accounts = new AccountService(store as never, new EmailService(), config);
  const billing = {
    publicPayPalConfig: () => null,
    subscription: async () => null,
  };
  const authService = new AuthService(
    sessions,
    accounts,
    billing as never,
    config,
    new FirebaseAuthService(config),
  );
  class EmailAuthTestModule {}
  Module({
    controllers: [AuthController, AccountController],
    providers: [
      { provide: SessionService, useValue: sessions },
      { provide: AccountService, useValue: accounts },
      { provide: AuthService, useValue: authService },
    ],
  })(EmailAuthTestModule);
  const app = await NestFactory.create<NestExpressApplication>(EmailAuthTestModule, { logger: false });
  app.use(session({ secret: 'test-secret-'.repeat(4), resave: false, saveUninitialized: false }));
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const address = app.getHttpServer().address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api`;
  const post = (path: string, body?: unknown, cookie?: string) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  assert.equal((await post('/account/email', { email: 'new@example.com' })).status, 401);
  assert.equal((await post('/account/email/resend')).status, 401);

  const login = await post('/auth/local');
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const initial = await (await fetch(base + '/session', { headers: { Cookie: cookie } })).json() as Record<string, unknown>;
  assert.equal(initial.email, null);
  assert.equal(initial.emailVerified, false);
  assert.equal(initial.emailVerificationAvailable, true);

  assert.equal((await post('/account/email', { email: 'not-an-email' }, cookie)).status, 400);
  assert.equal((await post('/account/email', { email: 'new@example.com', extra: true }, cookie)).status, 400);
  const saved = await post('/account/email', { email: '  New@Example.COM ' }, cookie);
  assert.equal(saved.status, 201);
  assert.deepEqual(await saved.json(), { email: 'new@example.com', emailVerified: false, linkSent: true });
  const afterSave = await (await fetch(base + '/session', { headers: { Cookie: cookie } })).json() as Record<string, unknown>;
  assert.equal(afterSave.email, 'new@example.com');
  assert.equal(afterSave.emailVerified, false);

  const resent = await post('/account/email/resend', {}, cookie);
  assert.equal(resent.status, 201);
  assert.deepEqual(await resent.json(), { email: 'new@example.com', emailVerified: false, linkSent: true });

  const verified = await post('/account/email/verify', { token: 'V'.repeat(43) });
  assert.equal(verified.status, 201);
  assert.deepEqual(await verified.json(), { email: 'new@example.com', emailVerified: true });
  const badToken = await post('/account/email/verify', { token: 'invalid' });
  assert.equal(badToken.status, 400);
  assert.equal((await badToken.json() as { message: string }).message, 'This verification link is invalid or has expired.');

  delete process.env.RESEND_API_KEY;
  const unavailable = await post('/account/email/resend', {}, cookie);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json() as { message: string }).message, 'Email verification is currently unavailable.');
});
