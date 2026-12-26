import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { SessionService } from '../src/auth/session.service';
import { isSubscriptionActive } from '../src/auth/subscription';
import type { PostgresStore } from '../src/auth/postgres-store';
import type { Request } from 'express';

test('sessions use the shared request store and keep account plans server-side', async () => {
  const users = new Map<string, string>();
  const store = {
    login: async (id: string, name: string) => { users.set(id, name); },
    accountEmail: async () => ({ email: null, emailVerified: false }),
    subscription: async () => ({ plan: 'business', status: 'canceled', periodEnd: 1893456000000 }),
  } as unknown as PostgresStore;
  const sessions = new SessionService(store);
  let regenerated = false;
  let destroyed = false;
  const data = {
    regenerate(callback: (error?: Error) => void) { regenerated = true; callback(); },
    destroy(callback: (error?: Error) => void) { destroyed = true; delete (this as { staybook?: unknown }).staybook; callback(); },
  };
  const request = { session: data } as unknown as Request;
  const session = await sessions.create(request, 'google:user', 'First');
  assert.equal(regenerated, true);
  assert.equal(users.get('google:user'), 'First');
  assert.equal(sessions.require(request), session);
  assert.equal((await sessions.describe(session)).subscription?.status, 'canceled');
  await sessions.logout(request);
  assert.equal(destroyed, true);
  assert.equal(sessions.lookup(request), undefined);
});

test('PostgreSQL account store preserves a canceled subscription on later login', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  try {
    const store = new PostgresStore(pool);
    await store.login('google:existing', 'First');
    await store.updateSubscription('google:existing', { plan: 'business', status: 'canceled', periodEnd: 1893456000000 });
    await store.login('google:existing', 'Updated');
    assert.deepEqual(await store.subscription('google:existing'), { plan: 'business', status: 'canceled', periodEnd: 1893456000000 });
    assert.equal(await store.subscription('missing'), null);
  } finally { await pool.end(); }
});

test('login captures a verified Google email only when the account has none', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  try {
    const store = new PostgresStore(pool);
    assert.deepEqual(await store.accountEmail('google:missing'), { email: null, emailVerified: false });
    await store.login('google:owner', 'Owner', 'Owner@Example.com');
    assert.deepEqual(await store.accountEmail('google:owner'), { email: 'owner@example.com', emailVerified: true });
    await store.login('google:owner', 'Owner renamed', 'other@example.com');
    assert.deepEqual(await store.accountEmail('google:owner'), { email: 'owner@example.com', emailVerified: true });
    await store.login('local', 'Local guest');
    assert.deepEqual(await store.accountEmail('local'), { email: null, emailVerified: false });
  } finally { await pool.end(); }
});

test('subscription helper accepts only an active, non-free, unexpired period', () => {
  const now = 1000;
  assert.equal(isSubscriptionActive({ plan: 'subscriber', status: 'active', periodEnd: 1001 }, now), true);
  for (const status of ['past_due', 'canceled', 'expired'] as const) {
    assert.equal(isSubscriptionActive({ plan: 'subscriber', status, periodEnd: 1001 }, now), false);
  }
  assert.equal(isSubscriptionActive({ plan: 'free', status: 'active', periodEnd: 1001 }, now), false);
  assert.equal(isSubscriptionActive({ plan: 'subscriber', status: 'active', periodEnd: null }, now), false);
  assert.equal(isSubscriptionActive({ plan: 'subscriber', status: 'active', periodEnd: 1000 }, now), false);
  assert.equal(isSubscriptionActive(null, now), false);
});

test('subscribing activates a 30-day period and does not extend an active one', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  const day = 24 * 60 * 60 * 1000;
  try {
    const store = new PostgresStore(pool);
    await store.login('google:buyer', 'Buyer');
    const now = 1_800_000_000_000;
    const first = await store.activateSubscription('google:buyer', now);
    assert.deepEqual(first, { plan: 'subscriber', status: 'active', periodEnd: now + 30 * day });
    const second = await store.activateSubscription('google:buyer', now + 60_000);
    assert.deepEqual(second, first);
    assert.deepEqual(await store.subscription('google:buyer'), first);
    await store.updateSubscription('google:buyer', { plan: 'subscriber', status: 'expired', periodEnd: now });
    const third = await store.activateSubscription('google:buyer', now + 2 * day);
    assert.deepEqual(third, { plan: 'subscriber', status: 'active', periodEnd: now + 32 * day });
  } finally { await pool.end(); }
});

test('subscribing inserts a subscription row for users without one', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  try {
    const store = new PostgresStore(pool);
    await store.login('local', 'Local guest');
    const now = 1_800_000_000_000;
    const created = await store.activateSubscription('local', now);
    assert.deepEqual(created, { plan: 'subscriber', status: 'active', periodEnd: now + 30 * 24 * 60 * 60 * 1000 });
    assert.deepEqual(await store.subscription('local'), created);
  } finally { await pool.end(); }
});

test('unsubscribing returns the user to the free plan immediately and is idempotent', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  try {
    const store = new PostgresStore(pool);
    await store.login('google:buyer', 'Buyer');
    const now = 1_800_000_000_000;
    await store.activateSubscription('google:buyer', now);
    const free = await store.deactivateSubscription('google:buyer', now + 1000);
    assert.deepEqual(free, { plan: 'free', status: 'active', periodEnd: null });
    assert.deepEqual(await store.subscription('google:buyer'), free);
    assert.deepEqual(await store.deactivateSubscription('google:buyer', now + 2000), free);
    assert.deepEqual(await store.deactivateSubscription('google:missing', now), free);
  } finally { await pool.end(); }
});

test('legacy provider credentials are removed from restored sessions', async () => {
  const store = {
    accountEmail: async () => ({ email: null, emailVerified: false }),
    subscription: async () => null,
  } as unknown as PostgresStore;
  const sessions = new SessionService(store);
  const legacy = { user: { id: 'google:owner', name: 'Owner' }, expires: Date.now() + 60000, connection: { key: 'old-private-key' }, pending: { state: 'old' } };
  const request = { session: { staybook: legacy }, sessionID: 'test' } as unknown as Request;
  const restored = sessions.lookup(request);
  assert.ok(restored?.sessionMarker);
  assert.equal('connection' in legacy, false);
  assert.equal('pending' in legacy, false);
  assert.doesNotMatch(JSON.stringify(await sessions.describe(restored)), /old-private-key/);
});

test('session email state is exposed and email actions use Resend when configured', async (t) => {
  const keys = ['RESEND_API_KEY', 'EMAIL_FROM'] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of keys) delete process.env[key];
  let state: { email: string | null; emailVerified: boolean } = { email: 'owner@example.com', emailVerified: false };
  const store = {
    accountEmail: async () => state,
    updateEmail: async (_id: string, email: string, send: (to: string, token: string) => Promise<unknown>) => {
      const address = email.trim().toLowerCase();
      await send(address, 'T'.repeat(43));
      state = { email: address, emailVerified: false };
      return { linkSent: true };
    },
    resendEmailVerification: async (_id: string, send: (to: string, token: string) => Promise<unknown>) => {
      await send(state.email!, 'R'.repeat(43));
      return { linkSent: true };
    },
    verifyEmail: async (token: string) => (token === 'V'.repeat(43) ? { email: state.email!, emailVerified: true } : null),
    subscription: async () => null,
  } as unknown as PostgresStore;
  const sessions = new SessionService(store);
  const request = {
    session: { staybook: { user: { id: 'local', name: 'Owner' }, expires: Date.now() + 60000 } },
  } as unknown as Request;
  const session = request.session.staybook;
  assert.equal((await sessions.describe(session)).email, 'owner@example.com');
  assert.equal((await sessions.describe(session)).emailVerified, false);
  assert.equal((await sessions.describe(session)).emailVerificationAvailable, false);
  await assert.rejects(sessions.updateEmail(request, 'new@example.com'), ServiceUnavailableException);
  await assert.rejects(sessions.resendEmail(request), ServiceUnavailableException);

  process.env.RESEND_API_KEY = 're_test';
  process.env.EMAIL_FROM = 'Staybook <noreply@staybook.test>';
  const calls: Array<{ url: string; body: Record<string, string> }> = [];
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
  });
  assert.equal((await sessions.describe(session)).emailVerificationAvailable, true);
  assert.deepEqual(await sessions.updateEmail(request, 'New@Example.com'), {
    email: 'new@example.com',
    emailVerified: false,
    linkSent: true,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].body.to, 'new@example.com');
  assert.match(calls[0].body.html, /\/verify-email\?token=TTTT/);
  assert.deepEqual(await sessions.resendEmail(request), {
    email: 'new@example.com',
    emailVerified: false,
    linkSent: true,
  });
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.html, /\/verify-email\?token=RRRR/);
  assert.deepEqual(await sessions.verifyEmail('V'.repeat(43)), { email: 'new@example.com', emailVerified: true });
  await assert.rejects(sessions.verifyEmail('invalid-token'), (error: unknown) => {
    assert.ok(error instanceof BadRequestException);
    assert.equal(error.message, 'This verification link is invalid or has expired.');
    return true;
  });
});

test('a PayPal order grants access once, only to its owner, after capture', async () => {
  const { PostgresStore } = await import('../src/auth/postgres-store');
  const { testPool } = await import('./postgres-fixture');
  const pool = testPool();
  try {
    const store = new PostgresStore(pool);
    await store.login('google:paypal-owner', 'Owner');
    await store.login('google:paypal-other', 'Other');
    await store.savePayPalOrder('google:paypal-owner', 'TESTORDER', 'sandbox', { value: '1.00', currency_code: 'USD' });
    let captures = 0;
    const capture = async (amount: { value: string; currency_code: string }) => {
      assert.deepEqual(amount, { value: '1.00', currency_code: 'USD' });
      captures++;
      return 'TESTCAPTURE';
    };

    await assert.rejects(store.completePayPalOrder('google:paypal-other', 'TESTORDER', 'sandbox', capture), /not found/);
    await assert.rejects(store.completePayPalOrder('google:paypal-owner', 'TESTORDER', 'live', capture), /not found/);
    assert.equal(captures, 0);
    await assert.rejects(store.completePayPalOrder('google:paypal-owner', 'TESTORDER', 'sandbox', async () => {
      throw new Error('Payment declined');
    }), /Payment declined/);
    assert.equal((await store.subscription('google:paypal-owner'))?.plan, 'free');

    await store.completePayPalOrder('google:paypal-owner', 'TESTORDER', 'sandbox', capture);
    assert.equal((await store.subscription('google:paypal-owner'))?.plan, 'subscriber');
    await store.deactivateSubscription('google:paypal-owner');
    await store.completePayPalOrder('google:paypal-owner', 'TESTORDER', 'sandbox', capture);
    assert.equal(captures, 1);
    assert.equal((await store.subscription('google:paypal-owner'))?.plan, 'free');
  } finally {
    await pool.end();
  }
});
