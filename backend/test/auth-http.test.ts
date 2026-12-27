import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import session from 'express-session';

test('local sign-in sets a session cookie and logout invalidates it over HTTP', async t => {
  const keys = ['LOCAL_PREVIEW', 'APP_ORIGIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_APP_ID', 'PAYPAL_CHECKOUT_ENABLED', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'AMPLIFY_ENVIRONMENT_NAME'] as const;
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
  process.env.PAYPAL_CLIENT_ID = 'test-client-id';
  process.env.PAYPAL_CLIENT_SECRET = 'test-client-secret';

  const { AuthController } = await import('../src/auth/auth.controller');
  const { BillingController } = await import('../src/billing/billing.controller');
  const { AuthService } = await import('../src/auth/auth.service');
  const { FirebaseAuthService } = await import('../src/auth/firebase-auth.service');
  const { SessionService } = await import('../src/auth/session.service');
  const { AccountService } = await import('../src/account/account.service');
  const { BillingService } = await import('../src/billing/billing.service');
  const { EmailService } = await import('../src/email/email.service');
  const { AppConfigService } = await import('../src/config/app-config.service');
  const config = new AppConfigService();
  let subscription: { plan: string; status: 'active' | 'past_due' | 'canceled' | 'expired'; periodEnd: number | null } | null = null;
  const accountStore = {
    login: async () => {},
    accountEmail: async () => ({ email: null, emailVerified: false }),
  };
  const billingStore = {
    subscription: async () => subscription,
    deactivateSubscription: async () => (subscription = { plan: 'free', status: 'active', periodEnd: null }),
  };
  const sessions = new SessionService();
  const accounts = new AccountService(accountStore as never, new EmailService(), config);
  const billing = new BillingService(config, billingStore as never);
  const authService = new AuthService(
    sessions,
    accounts,
    billing,
    config,
    new FirebaseAuthService(config),
  );
  class AuthTestModule {}
  Module({
    controllers: [AuthController, BillingController],
    providers: [
      { provide: SessionService, useValue: sessions },
      { provide: AuthService, useValue: authService },
      { provide: BillingService, useValue: billing },
    ],
  })(AuthTestModule);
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
  assert.equal((await login.json() as { name: string }).name, 'Demo Owner');
  const current = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  const currentSession = await current.json() as { name: string; paypal: unknown; email: unknown; emailVerified: unknown; emailVerificationAvailable: unknown };
  assert.equal(currentSession.name, 'Demo Owner');
  assert.equal(currentSession.paypal, null);
  assert.equal(currentSession.email, null);
  assert.equal(currentSession.emailVerified, false);
  assert.equal(typeof currentSession.emailVerificationAvailable, 'boolean');
  const anonymous = await fetch(`${base}/subscription/paypal/orders`, { method: 'POST' });
  assert.equal(anonymous.status, 401);
  const subscribe = await fetch(`${base}/subscription/paypal/orders`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(subscribe.status, 503);
  const capture = await fetch(`${base}/subscription/paypal/capture`, {
    method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId: 'TESTORDER' }),
  });
  assert.equal(capture.status, 503);
  const bypass = await fetch(`${base}/subscription/subscribe`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(bypass.status, 404);
  const updated = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  assert.equal((await updated.json() as { subscription: unknown }).subscription, null);
  const anonymousUnsubscribe = await fetch(`${base}/subscription/unsubscribe`, { method: 'POST' });
  assert.equal(anonymousUnsubscribe.status, 401);
  const unsubscribe = await fetch(`${base}/subscription/unsubscribe`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(unsubscribe.status, 201);
  assert.deepEqual(await unsubscribe.json(), { plan: 'free', status: 'active', periodEnd: null });
  const downgraded = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  assert.deepEqual((await downgraded.json() as { subscription: unknown }).subscription, { plan: 'free', status: 'active', periodEnd: null });
  const logout = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(logout.status, 201);
  const after = await fetch(`${base}/session`, { headers: { Cookie: cookie } });
  assert.equal((await after.json() as { name: string | null }).name, null);
  const afterLogout = await fetch(`${base}/subscription/paypal/orders`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(afterLogout.status, 401);
});
