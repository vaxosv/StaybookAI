import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'libpg-query';
import { testPool } from './postgres-fixture';

const migrationPath = resolve(__dirname, '../../migrations/20261225150000_remove_non_groq_ai_usage.sql');

test('non-Groq accounting migration preserves Groq generations and their parents', async () => {
  const migrationSql = readFileSync(migrationPath, 'utf8');
  await parse(migrationSql);
  const pool = testPool();
  const groqModel = 'groq:openai/gpt-oss-20b';
  const requests = [
    { id: '00000000-0000-4000-8000-000000000001', key: '10000000-0000-4000-8000-000000000001', models: ['z-ai/glm-5.3:free'] },
    { id: '00000000-0000-4000-8000-000000000002', key: '10000000-0000-4000-8000-000000000002', models: ['legacy/free'] },
    { id: '00000000-0000-4000-8000-000000000003', key: '10000000-0000-4000-8000-000000000003', models: [groqModel] },
    { id: '00000000-0000-4000-8000-000000000004', key: '10000000-0000-4000-8000-000000000004', models: ['legacy/mixed', groqModel] },
  ];
  try {
    const usageSchema = readFileSync(resolve(__dirname, '../../migrations/20261221195752_create_ai_usage.sql'), 'utf8');
    for (const statement of usageSchema.split(';').map(value => value.trim()).filter(value => value && !value.includes('ENABLE ROW LEVEL SECURITY'))) {
      await pool.query(statement);
    }
    await pool.query("INSERT INTO staybook_users(id,name,last_login) VALUES('owner','Owner',0)");
    let generationNumber = 1;
    for (const request of requests) {
      await pool.query("INSERT INTO staybook_ai_requests(id,owner_id,idempotency_key,status) VALUES($1,'owner',$2,'succeeded')", [request.id, request.key]);
      for (const model of request.models) {
        const generationId = `20000000-0000-4000-8000-${String(generationNumber++).padStart(12, '0')}`;
        await pool.query("INSERT INTO staybook_ai_generations(id,request_id,owner_id,requested_model,status) VALUES($1,$2,'owner',$3,'succeeded')", [generationId, request.id, model]);
      }
    }

    await pool.query(migrationSql);

    const remainingRequests = await pool.query<{ id: string }>('SELECT id FROM staybook_ai_requests ORDER BY id');
    assert.deepEqual(remainingRequests.rows.map(row => row.id), [requests[2].id, requests[3].id]);
    const remainingGenerations = await pool.query<{ requested_model: string }>('SELECT requested_model FROM staybook_ai_generations ORDER BY requested_model');
    assert.equal(remainingGenerations.rowCount, 2);
    assert.deepEqual(remainingGenerations.rows.map(row => row.requested_model), [groqModel, groqModel]);
  } finally {
    await pool.end();
  }
});
