import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { UsageReconciler } from '../src/ai/usage-reconciler';
import { reconcileGeneration } from '../src/ai/reconcile-generation';

test('reconciliation fills missing costs and disables the provider on unexpected charges', async t => {
  const original = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = 'test-key';
  t.after(() => { if (original === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = original; });
  const queries: string[] = [];
  const client = { query: async (sql: string) => { queries.push(sql); }, release() {} };
  const pool = {
    query: async () => ({ rows: [{ id: 'internal', provider_generation_id: 'gen-test' }] }),
    connect: async () => client,
  } as unknown as Pool;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { total_cost: 0.01 } }));
  await new UsageReconciler(pool).run();
  assert.ok(queries.some(query => query.includes('enabled=false')));
  assert.ok(queries.some(query => query.includes('COALESCE(cost')));
  assert.ok(queries.includes('COMMIT'));
});

test('unavailable or invalid provider costs do not write to the database', async t => {
  let connected = false;
  const pool = { connect: async () => { connected = true; throw new Error('unexpected connection'); } } as unknown as Pool;
  const row = { id: 'internal', provider_generation_id: 'gen-test' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  assert.equal(await reconcileGeneration(pool, 'test-key', row), false);
  fetchMock.mock.mockImplementation(async () => Response.json({ data: { total_cost: -1 } }));
  assert.equal(await reconcileGeneration(pool, 'test-key', row), false);
  assert.equal(connected, false);
});

test('reconciliation rolls back and releases the connection when a write fails', async t => {
  const queries: string[] = [];
  let released = false;
  const client = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('UPDATE staybook_ai_generations')) throw new Error('write failed');
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { total_cost: 0 } }));
  await assert.rejects(reconcileGeneration(pool, 'test-key', { id: 'internal', provider_generation_id: 'gen-test' }));
  assert.ok(queries.includes('ROLLBACK'));
  assert.equal(released, true);
});
