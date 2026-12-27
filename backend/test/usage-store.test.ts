import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { parse } from 'libpg-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { UsageStore } from '../src/assistant/usage/usage-store';

function fixture(owner = 0, global = 0, minute = 0, duplicate = false, superuser = false, subscribed = false) {
  const queries: string[] = [];
  const client = {
    async query(sql: string) {
      queries.push(sql);
      if (sql.includes('SELECT enabled FROM staybook_ai_control')) return { rows: [{ enabled: true }] };
      if (sql.includes('EXISTS(SELECT 1 FROM staybook_superusers WHERE user_id=$1)')) return { rows: [{ admin: superuser }] };
      if (sql.includes('AS subscribed')) return { rows: [{ subscribed }] };
      if (sql.includes('SELECT id FROM staybook_ai_requests')) return { rowCount: duplicate ? 1 : 0, rows: [] };
      if (sql.includes('AS owner_count')) return { rows: [{ owner_count: String(owner), global_count: String(global), minute_count: String(minute) }] };
      return { rowCount: 1, rows: [] };
    },
    release() { queries.push('release'); },
  };
  return { queries, store: new UsageStore({ connect: async () => client } as unknown as Pool) };
}
const limits = { ownerDaily: 2, subscriberDaily: 4, globalDaily: 10, globalMinute: 3 };

test('quota reservation commits request and provider attempt together', async () => {
  const { store, queries } = fixture(1, 2, 1);
  const result = await store.reserve('owner', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits);
  assert.notEqual(result.requestId, result.generationId);
  assert.ok(queries.some(q => q.includes('pg_advisory_xact_lock')));
  assert.ok(queries.some(q => q.includes('INSERT INTO staybook_ai_generations')));
  assert.ok(queries.includes('COMMIT'));
});

test('quota and duplicate requests roll back without dispatching', async () => {
  for (const f of [fixture(2), fixture(0, 10), fixture(0, 0, 3), fixture(0, 0, 0, true)]) {
    await assert.rejects(f.store.reserve('owner', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits));
    assert.ok(f.queries.includes('ROLLBACK'));
    assert.ok(!f.queries.some(q => q.includes('INSERT INTO staybook_ai_generations')));
  }
});

test('usage migration parses as PostgreSQL', async () => {
  const sql = readFileSync(resolve(__dirname, '../../migrations/20261221195752_create_ai_usage.sql'), 'utf8');
  await parse(sql);
  await parse(readFileSync(resolve(__dirname, '../../migrations/20261222172904_owner_quota_exemption.sql'), 'utf8'));
});

test('super admin bypasses all AI limits and stays out of project counts', async () => {
  const { store, queries } = fixture(99, 99, 99, false, true);
  const result = await store.reserve('google:super', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits);
  assert.notEqual(result.requestId, result.generationId);
  assert.ok(queries.some(q => q.includes('EXISTS(SELECT 1 FROM staybook_superusers WHERE user_id=$1)')));
  const counts = queries.find(q => q.includes('AS owner_count'));
  assert.match(counts ?? '', /NOT EXISTS \(SELECT 1 FROM staybook_superusers/);
  assert.ok(queries.includes('COMMIT'));
});

test('superuser lookup queries the database table', async () => {
  const queries: string[] = [];
  const pool = {
    query: async (sql: string) => {
      queries.push(sql);
      return { rows: [{ admin: true }] };
    },
  };
  const store = new UsageStore(pool as unknown as Pool);
  assert.equal(await store.isSuperuser('google:super'), true);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /staybook_superusers/);
});

test('active subscriber can use the higher owner daily allowance and it counts toward shared caps', async () => {
  const { store, queries } = fixture(2, 0, 0, false, false, true);
  const result = await store.reserve('subscriber', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits);
  assert.notEqual(result.requestId, result.generationId);
  const subscription = queries.find(q => q.includes('AS subscribed'));
  assert.match(subscription ?? '', /staybook_subscriptions/);
  assert.match(subscription ?? '', /plan <> 'free'/);
  assert.match(subscription ?? '', /status='active'/);
  assert.match(subscription ?? '', /period_end > \$2/);
  for (const f of [fixture(4, 0, 0, false, false, true), fixture(0, 10, 0, false, false, true), fixture(0, 0, 3, false, false, true)]) {
    await assert.rejects(f.store.reserve('subscriber', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits));
    assert.ok(f.queries.includes('ROLLBACK'));
  }
});

test('subscription lookup queries the database for an active non-free period', async () => {
  const queries: string[] = [];
  const pool = {
    query: async (sql: string) => {
      queries.push(sql);
      return { rows: [{ subscribed: sql.includes('staybook_subscriptions') }] };
    },
  };
  const store = new UsageStore(pool as unknown as Pool);
  assert.equal(await store.isSubscribed('google:owner'), true);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /staybook_subscriptions/);
});

test('disabled free-only guard blocks reservations', async () => {
  const queries: string[] = [];
  const client = { query: async (sql: string) => {
    queries.push(sql);
    if (sql.includes('SELECT enabled')) return { rows: [{ enabled: false }] };
    return { rows: [], rowCount: 0 };
  }, release() {} };
  const store = new UsageStore({ connect: async () => client } as unknown as Pool);
  await assert.rejects(store.reserve('owner', '9f3ea155-42e7-4c7b-bab4-54888b53b42d', 'groq:openai/gpt-oss-20b', limits));
  assert.ok(queries.includes('ROLLBACK'));
  assert.ok(!queries.some(q => q.includes('INSERT INTO staybook_ai_requests')));
});
