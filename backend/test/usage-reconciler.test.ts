import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { UsageReconciler } from '../src/ai/usage-reconciler';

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
