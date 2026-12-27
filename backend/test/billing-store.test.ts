import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresAccountStore } from '../src/account/postgres-account.store';
import { PostgresBillingStore } from '../src/billing/postgres-billing.store';
import { isSubscriptionActive } from '../src/billing/subscription';
import { testPool } from './postgres-fixture';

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
  const pool = testPool();
  const day = 24 * 60 * 60 * 1000;
  try {
    const accounts = new PostgresAccountStore(pool);
    const store = new PostgresBillingStore(pool);
    await accounts.login('google:buyer', 'Buyer');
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
  const pool = testPool();
  try {
    const accounts = new PostgresAccountStore(pool);
    const store = new PostgresBillingStore(pool);
    await accounts.login('local', 'Local guest');
    const now = 1_800_000_000_000;
    const created = await store.activateSubscription('local', now);
    assert.deepEqual(created, { plan: 'subscriber', status: 'active', periodEnd: now + 30 * 24 * 60 * 60 * 1000 });
    assert.deepEqual(await store.subscription('local'), created);
  } finally { await pool.end(); }
});

test('unsubscribing returns the user to the free plan immediately and is idempotent', async () => {
  const pool = testPool();
  try {
    const accounts = new PostgresAccountStore(pool);
    const store = new PostgresBillingStore(pool);
    await accounts.login('google:buyer', 'Buyer');
    const now = 1_800_000_000_000;
    await store.activateSubscription('google:buyer', now);
    const free = await store.deactivateSubscription('google:buyer', now + 1000);
    assert.deepEqual(free, { plan: 'free', status: 'active', periodEnd: null });
    assert.deepEqual(await store.subscription('google:buyer'), free);
    assert.deepEqual(await store.deactivateSubscription('google:buyer', now + 2000), free);
    assert.deepEqual(await store.deactivateSubscription('google:missing', now), free);
  } finally { await pool.end(); }
});

test('a PayPal order grants access once, only to its owner, after capture', async () => {
  const pool = testPool();
  try {
    const accounts = new PostgresAccountStore(pool);
    const store = new PostgresBillingStore(pool);
    await accounts.login('google:paypal-owner', 'Owner');
    await accounts.login('google:paypal-other', 'Other');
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
