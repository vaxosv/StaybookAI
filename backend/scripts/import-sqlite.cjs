// One-time import into an empty PostgreSQL schema. No credentials or row data are logged.
const { DatabaseSync } = require('node:sqlite');
const { createDatabaseConnector } = require('@aws-amplifygen3/db-js');
const { Pool } = require('pg');

const tables = [
  ['users', 'staybook_users', ['id', 'name', 'last_login']],
  ['subscriptions', 'staybook_subscriptions', ['user_id', 'plan', 'status', 'period_end', 'updated_at']],
  ['settings', 'staybook_settings', ['name', 'value']],
  ['booking_properties', 'staybook_properties', ['id', 'owner', 'name', 'address', 'notes', 'archived']],
  ['booking_reservations', 'staybook_reservations', ['id', 'owner', 'property_id', 'guest', 'contact', 'check_in', 'check_out', 'price_cents', 'payment_status', 'notes', 'canceled']],
  ['booking_payments', 'staybook_payments', ['id', 'owner', 'booking_id', 'date', 'amount_cents']],
  ['booking_expenses', 'staybook_expenses', ['id', 'owner', 'property_id', 'description', 'date', 'amount_cents']],
];

async function importRows(sqlite, client) {
  const integrity = sqlite.prepare('PRAGMA integrity_check').get();
  if (integrity.integrity_check !== 'ok') throw new Error('SQLite integrity check failed');
  await client.query('BEGIN');
  try {
    await client.query('LOCK TABLE ' + tables.map(([, target]) => 'public.' + target).join(', ') + ' IN ACCESS EXCLUSIVE MODE');
    for (const [, target] of tables) {
      const existing = await client.query('SELECT EXISTS(SELECT 1 FROM public.' + target + ') AS present');
      if (existing.rows[0].present) throw new Error('Target table ' + target + ' is not empty');
    }
    const counts = {};
    for (const [source, target, columns] of tables) {
      const rows = sqlite.prepare('SELECT ' + columns.join(',') + ' FROM ' + source).all();
      const query = 'INSERT INTO public.' + target + '(' + columns.join(',') + ') VALUES (' + columns.map((_, i) => '$' + (i + 1)).join(',') + ')';
      for (const row of rows) {
        const values = columns.map(column => ['archived', 'canceled'].includes(column) ? Boolean(row[column]) : row[column]);
        await client.query(query, values);
      }
      const actual = await client.query('SELECT count(*)::int AS count FROM public.' + target);
      if (actual.rows[0].count !== rows.length) throw new Error('Import count mismatch for ' + target);
      counts[target] = rows.length;
    }
    await client.query('COMMIT');
    return counts;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const file = process.argv[2];
  if (!file || process.argv.length !== 3) throw new Error('Usage: node scripts/import-sqlite.cjs /path/to/backup.sqlite');
  const sqlite = new DatabaseSync(file, { readOnly: true });
  let pool, client;
  try {
    pool = new Pool(await createDatabaseConnector().pgConfig());
    client = await pool.connect();
    console.log(JSON.stringify({ imported: await importRows(sqlite, client) }));
  } finally {
    if (client) client.release();
    if (pool) await pool.end();
    sqlite.close();
  }
}
module.exports = { importRows };
if (require.main === module) main().catch(error => { console.error('Import failed:', error.code || error.name); process.exitCode = 1; });
