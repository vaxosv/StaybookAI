import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { UsageStore } from '../src/ai/usage-store';

const host = process.env.STAYBOOK_TEST_PGHOST;
const password = process.env.STAYBOOK_TEST_PGPASSWORD;
const preview = process.env.STAYBOOK_TEST_CONFIRM_PREVIEW === 'yes';
test('real PostgreSQL enforces per-owner quota under concurrent submissions', { skip: !host || !password || !preview }, async () => {
  const pool = new Pool({ host, port: 5432, database: 'amplify', user: 'amplify_admin', password, ssl: { rejectUnauthorized: true }, max: 12 });
  const suffix = randomUUID();
  const owner = 'integration-test:' + suffix;
  const other = 'integration-test-other:' + suffix;
  const store = new UsageStore(pool);
  try {
    await pool.query('INSERT INTO staybook_users(id,name,last_login) VALUES($1,$2,$3),($4,$2,$3)', [owner, 'Integration test', Date.now(), other]);
    const limits = { ownerDaily: 2, globalDaily: 1000000, globalMinute: 1000000 };
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => store.reserve(owner, randomUUID(), 'openrouter/free', limits)));
    assert.equal(results.filter(x => x.status === 'fulfilled').length, 2);
    assert.equal(await store.current(owner), 2);
    const separate = await store.reserve(other, randomUUID(), 'openrouter/free', limits);
    await store.sent(separate.requestId, separate.generationId);
    await store.finish(separate.requestId, separate.generationId, 'succeeded', { totalTokens: 9, cost: '0' });
    assert.equal(await store.current(other), 1);
    const stats = await pool.query('SELECT total_tokens,cost FROM staybook_ai_generations WHERE id=$1', [separate.generationId]);
    assert.equal(Number(stats.rows[0].total_tokens), 9);
    assert.equal(Number(stats.rows[0].cost), 0);
  } finally {
    await pool.query('DELETE FROM staybook_ai_generations WHERE owner_id IN ($1,$2)', [owner, other]);
    await pool.query('DELETE FROM staybook_ai_requests WHERE owner_id IN ($1,$2)', [owner, other]);
    await pool.query('DELETE FROM staybook_users WHERE id IN ($1,$2)', [owner, other]);
    await pool.end();
  }
});
