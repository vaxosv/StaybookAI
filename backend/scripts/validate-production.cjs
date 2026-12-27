// Runs the migration, import, and repository checks in one transaction, then rolls it back.
// Only run against the intended empty production database after explicit approval.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');
const { createDatabaseConnector } = require('@aws-amplifygen3/db-js');
const { importRows } = require('./import-sqlite.cjs');
const { PostgresAccountStore } = require('../dist/account/postgres-account.store');
const { PostgresBillingStore } = require('../dist/billing/postgres-billing.store');
const { PostgresBookingStore } = require('../dist/booking/postgres-booking.store');
const { PostgresSessionStore } = require('../dist/auth/postgres-session-store');
const { SessionOperations } = require('../dist/assistant/analysis/session-operations');

async function main() {
  const backup = process.argv[2];
  if (!backup || process.argv.length !== 3) throw new Error('A SQLite backup path is required');
  const sqlite = new DatabaseSync(backup, { readOnly: true });
  let pool, client, store;
  try {
    pool = new Pool(await createDatabaseConnector().pgConfig());
    client = await pool.connect();
    const existing = await client.query("SELECT to_regclass('public.staybook_users') AS existing");
    if (existing.rows[0].existing) throw new Error('Expected an empty Staybook schema');
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL statement_timeout='15s'");
      await client.query(readFileSync(resolve(__dirname, '../../migrations/20261220134612_create_staybook_tables.sql'), 'utf8'));
      let depth = 0;
      const facade = {
        query(query, params) {
          if (query === 'BEGIN') return client.query('SAVEPOINT staybook_test_' + (++depth));
          if (query === 'COMMIT') return client.query('RELEASE SAVEPOINT staybook_test_' + (depth--));
          if (query === 'ROLLBACK') return client.query('ROLLBACK TO SAVEPOINT staybook_test_' + (depth--));
          return client.query(query, params);
        },
        release() {},
      };
      const fakePool = { query: facade.query.bind(facade), connect: async () => facade };
      console.log('Checking import');
      const imported = await importRows(sqlite, facade);
      await assert.rejects(importRows(sqlite, facade));
      console.log('Checking accounts and bookings');
      const suffix = randomUUID();
      const owner = 'google:smoke-' + suffix;
      const accounts = new PostgresAccountStore(fakePool);
      const billing = new PostgresBillingStore(fakePool);
      await accounts.login(owner, 'Smoke test');
      await billing.updateSubscription(owner, { plan: 'business', status: 'canceled', periodEnd: 1893456000000 });
      await accounts.login(owner, 'Updated');
      assert.equal((await billing.subscription(owner)).status, 'canceled');
      const bookings = new PostgresBookingStore(fakePool);
      const property = await bookings.property(owner, { name: 'Test', address: '', notes: '' });
      const booking = { propertyId: property.id, guest: 'Test', contact: '', checkIn: '2027-01-01', checkOut: '2027-01-03', priceCents: 1000, paymentStatus: 'unpaid', notes: '' };
      const reservation = await bookings.saveBooking(owner, booking);
      await assert.rejects(bookings.saveBooking(owner, { ...booking, checkIn: '2027-01-02', checkOut: '2027-01-04' }));
      await assert.rejects(bookings.payment('other-owner', { bookingId: reservation.id, date: '2027-01-01', amountCents: 10 }));
      await bookings.payment(owner, { bookingId: reservation.id, date: '2027-01-01', amountCents: 10 });
      assert.equal((await bookings.list(owner)).payments.length, 1);
      assert.equal((await bookings.list('other-owner')).bookings.length, 0);
      console.log('Checking shared sessions');
      store = new PostgresSessionStore(fakePool);
      const sid = 'smoke-' + suffix;
      const session = { cookie: { expires: new Date(Date.now() + 60000) }, staybook: { user: { id: owner, name: 'Test' }, expires: Date.now() + 60000 } };
      const set = () => new Promise((resolve, reject) => store.set(sid, session, error => error ? reject(error) : resolve()));
      const destroy = () => new Promise((resolve, reject) => store.destroy(sid, error => error ? reject(error) : resolve()));
      await set();
      const operations = new SessionOperations(fakePool);
      console.log('Checking analysis lease');
      const lease = await operations.acquire(sid, owner);
      assert.equal(await operations.active(sid, owner, lease), true);
      await assert.rejects(operations.acquire(sid, owner));
      await operations.release(sid, lease);
      const lease2 = await operations.acquire(sid, owner);
      await destroy();
      assert.equal(await operations.active(sid, owner, lease2), false);
      await set();
      assert.equal((await client.query('SELECT count(*)::int AS n FROM staybook_sessions WHERE sid=$1', [sid])).rows[0].n, 0);
      console.log(JSON.stringify({ import_counts: imported, repository_checks: 'passed', session_checks: 'passed' }));
    } finally { await client.query('ROLLBACK'); }
    const after = await client.query("SELECT to_regclass('public.staybook_users') AS existing");
    if (after.rows[0].existing) throw new Error('Rollback did not remove the test schema');
    console.log('Transaction rolled back; no test tables remain.');
  } finally {
    if (store) store.close();
    if (client) client.release();
    if (pool) await pool.end();
    sqlite.close();
  }
}
main().catch(error => {
  console.error('Validation failed:', error.code || error.name);
  if (error.code === '42P08') console.error(error.message);
  process.exitCode = 1;
});
