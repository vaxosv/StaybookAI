// Reconcile known OpenRouter generation IDs without storing prompts or credentials.
// Run with the selected environment's database connector and OPENROUTER_API_KEY.
const { Pool } = require('pg');
const { createDatabaseConnector } = require('@aws-amplifygen3/db-js');

async function main() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw Error('OPENROUTER_API_KEY is required');
  const pool = new Pool(await createDatabaseConnector().pgConfig());
  let checked = 0;
  let updated = 0;
  try {
    const rows = await pool.query(`SELECT id,provider_generation_id FROM staybook_ai_generations
      WHERE provider_generation_id IS NOT NULL AND cost IS NULL AND requested_model NOT LIKE 'groq:%'
      ORDER BY created_at LIMIT 50`);
    for (const row of rows.rows) {
      checked++;
      const url = new URL('https://openrouter.ai/api/v1/generation');
      url.searchParams.set('id', row.provider_generation_id);
      const response = await fetch(url, { headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!response.ok) continue;
      const body = await response.json();
      const cost = body?.data?.total_cost;
      if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) continue;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('staybook-ai-usage',0))");
        if (cost > 0) await client.query('UPDATE staybook_ai_control SET enabled=false WHERE id=true');
        await client.query('UPDATE staybook_ai_generations SET cost=COALESCE(cost,$2),updated_at=now() WHERE id=$1', [row.id, String(cost)]);
        await client.query('COMMIT');
        updated++;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    console.log(JSON.stringify({ checked, updated }));
  } finally { await pool.end(); }
}
main().catch(() => { console.error('Usage reconciliation failed. Check service availability and credentials.'); process.exitCode = 1; });
