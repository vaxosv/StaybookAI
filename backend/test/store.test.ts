import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionService } from '../src/auth/session.service';
import type { PostgresStore } from '../src/auth/postgres-store';
import type { Request, Response } from 'express';

test('sessions use the shared request store and keep account plans server-side', async () => {
  const users = new Map<string, string>();
  const store = {
    login: async (id: string, name: string) => { users.set(id, name); },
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
  const response = {} as Response;
  const session = await sessions.create(request, response, 'google:user', 'First');
  assert.equal(regenerated, true);
  assert.equal(users.get('google:user'), 'First');
  assert.equal(sessions.require(request), session);
  assert.equal((await sessions.describe(session)).subscription?.status, 'canceled');
  await sessions.logout(request, response);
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

test('legacy provider credentials are removed from restored sessions', async () => {
  const store = { subscription: async () => null } as unknown as PostgresStore;
  const sessions = new SessionService(store);
  const legacy = { user: { id: 'google:owner', name: 'Owner' }, expires: Date.now() + 60000, calls: [], connection: { key: 'old-private-key' }, pending: { state: 'old' } };
  const request = { session: { staybook: legacy }, sessionID: 'test' } as unknown as Request;
  const restored = sessions.lookup(request);
  assert.ok(restored?.sessionMarker);
  assert.equal('connection' in legacy, false);
  assert.equal('pending' in legacy, false);
  assert.doesNotMatch(JSON.stringify(await sessions.describe(restored)), /old-private-key/);
});
