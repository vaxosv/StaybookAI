import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresAccountStore } from '../src/account/postgres-account.store';
import { PostgresBillingStore } from '../src/billing/postgres-billing.store';
import { testPool } from './postgres-fixture';

test('PostgreSQL account store preserves a canceled subscription on later login', async () => {
  const pool = testPool();
  try {
    const accounts = new PostgresAccountStore(pool);
    const billing = new PostgresBillingStore(pool);
    await accounts.login('google:existing', 'First');
    await billing.updateSubscription('google:existing', { plan: 'business', status: 'canceled', periodEnd: 1893456000000 });
    await accounts.login('google:existing', 'Updated');
    assert.deepEqual(await billing.subscription('google:existing'), { plan: 'business', status: 'canceled', periodEnd: 1893456000000 });
    assert.equal(await billing.subscription('missing'), null);
  } finally { await pool.end(); }
});

test('login captures a verified Google email only when the account has none', async () => {
  const pool = testPool();
  try {
    const store = new PostgresAccountStore(pool);
    assert.deepEqual(await store.accountEmail('google:missing'), { email: null, emailVerified: false });
    await store.login('google:owner', 'Owner', 'Owner@Example.com');
    assert.deepEqual(await store.accountEmail('google:owner'), { email: 'owner@example.com', emailVerified: true });
    await store.login('google:owner', 'Owner renamed', 'other@example.com');
    assert.deepEqual(await store.accountEmail('google:owner'), { email: 'owner@example.com', emailVerified: true });
    await store.login('local', 'Local guest');
    assert.deepEqual(await store.accountEmail('local'), { email: null, emailVerified: false });
  } finally { await pool.end(); }
});
