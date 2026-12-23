// Reconcile known OpenRouter generation IDs without storing prompts or credentials.
// Run with the selected environment's database connector and OPENROUTER_API_KEY.
const { Pool } = require('pg');
const { createDatabaseConnector } = require('@aws-amplifygen3/db-js');
const { reconcileGeneration } = require('../dist/ai/reconcile-generation');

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
      if (await reconcileGeneration(pool, key, row)) updated++;
    }
    console.log(JSON.stringify({ checked, updated }));
  } finally { await pool.end(); }
}
main().catch(() => { console.error('Usage reconciliation failed. Check service availability and credentials.'); process.exitCode = 1; });
