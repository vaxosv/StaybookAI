import test from 'node:test';
import assert from 'node:assert/strict';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { PostgresBookingStore, escapeLike } from '../src/booking/postgres-booking.store';
import { hashArgs, runIdempotent } from '../src/mcp/idempotency';
import { hashToken, McpTokenStore } from '../src/mcp/mcp-token.store';
import { testPool } from './postgres-fixture';

async function seeded(): Promise<{ pool: Pool; store: PostgresBookingStore }> {
  const pool = testPool();
  await pool.query("INSERT INTO staybook_users(id,name,last_login) VALUES('o1','Owner',1),('o2','Other',1)");
  const store = new PostgresBookingStore(pool);
  await store.property('o1', { name: 'Garden', address: '', notes: '' });
  await store.property('o1', { name: 'Loft', address: '', notes: '' });
  return { pool, store };
}

test('paginated reads, overlap filters, search and availability are owner-scoped', async () => {
  const { pool, store } = await seeded();
  try {
    const garden = (await store.apartmentsList('o1', 1, 10))[0].id as string;
    const loft = (await store.apartmentsList('o1', 1, 10))[1].id as string;
    assert.equal((await store.apartmentsList('o1', 2, 1)).length, 1);
    assert.equal((await store.apartmentsList('o2', 1, 20)).length, 0);
    await assert.rejects(() => store.apartmentGet('o2', garden), NotFoundException);

    const may = (await store.saveBooking('o1', { propertyId: garden, guest: 'Ann Lee', contact: 'ann@example.com', checkIn: '2027-04-29', checkOut: '2027-05-04', priceCents: 50000, paymentStatus: 'unpaid', notes: 'quiet' })).id;
    const june = (await store.saveBooking('o1', { propertyId: loft, guest: 'Bob', contact: '', checkIn: '2027-06-10', checkOut: '2027-06-12', priceCents: 20000, paymentStatus: 'paid', notes: '' })).id;
    await store.cancel('o1', june);

    // A stay spanning April 29 to May 4 still appears in a May query.
    const inMay = await store.bookingsFind('o1', { from: '2027-05-01', to: '2027-05-31', includeCanceled: false }, 1, 20);
    assert.deepEqual(inMay.map(b => b.id), [may]);
    assert.equal(inMay[0].canceled, false);
    assert.equal(typeof inMay[0].priceCents, 'number');
    assert.equal((await store.bookingsFind('o1', { includeCanceled: true }, 1, 20)).length, 2);
    assert.equal((await store.bookingsFind('o2', { includeCanceled: true }, 1, 20)).length, 0);

    // Search matches guest, contact and apartment name, case-insensitively.
    assert.deepEqual((await store.bookingsFind('o1', { query: 'ANN', includeCanceled: false }, 1, 20)).map(b => b.id), [may]);
    assert.deepEqual((await store.bookingsFind('o1', { query: 'ann@example', includeCanceled: false }, 1, 20)).map(b => b.id), [may]);
    assert.deepEqual((await store.bookingsFind('o1', { query: 'garden', includeCanceled: false }, 1, 20)).map(b => b.id), [may]);
    assert.equal(escapeLike('50%_a\\b'), '50\\%\\_a\\\\b');

    assert.equal((await store.bookingGet('o1', may)).notes, 'quiet');
    await assert.rejects(() => store.bookingGet('o2', may), NotFoundException);

    const free = await store.availability('o1', '2027-05-02', '2027-05-03');
    assert.deepEqual(free, [{ id: garden, name: 'Garden', available: false }, { id: loft, name: 'Loft', available: true }]);
    const afterCancel = await store.availability('o1', '2027-06-10', '2027-06-11');
    assert.deepEqual(afterCancel, [{ id: garden, name: 'Garden', available: true }, { id: loft, name: 'Loft', available: true }]);
    await assert.rejects(() => store.availability('o2', '2027-05-01', '2027-05-02', garden), NotFoundException);
  } finally { await pool.end(); }
});

test('partial edits preserve untouched fields and reject invalid merges', async () => {
  const { pool, store } = await seeded();
  try {
    const garden = (await store.property('o1', { name: 'Garden', address: '1 Main St', notes: 'gate code 42' })).id;
    await store.editApartment('o1', garden, { name: 'Garden Flat' });
    assert.deepEqual(await store.apartmentGet('o1', garden), { id: garden, name: 'Garden Flat', address: '1 Main St', notes: 'gate code 42' });
    await assert.rejects(() => store.editApartment('o2', garden, { name: 'Mine' }), NotFoundException);

    const booking = await store.saveBooking('o1', { propertyId: garden, guest: 'Ann', contact: '555', checkIn: '2027-05-01', checkOut: '2027-05-04', priceCents: 1000, paymentStatus: 'partial', notes: 'late arrival' });
    await store.editBooking('o1', booking.id, { checkOut: '2027-05-06' });
    assert.deepEqual(await store.bookingGet('o1', booking.id), { id: booking.id, propertyId: garden, guest: 'Ann', contact: '555', checkIn: '2027-05-01', checkOut: '2027-05-06', priceCents: 1000, paymentStatus: 'partial', notes: 'late arrival', canceled: false });
    // Moving checkout before the stored check-in is rejected by the full booking validation.
    await assert.rejects(() => store.editBooking('o1', booking.id, { checkOut: '2027-04-30' }));
    await assert.rejects(() => store.editBooking('o2', booking.id, { guest: 'Hacked' }), NotFoundException);
    await store.cancel('o1', booking.id);
    assert.deepEqual(await store.cancel('o1', booking.id), { ok: true });
    await assert.rejects(() => store.cancel('o2', booking.id), NotFoundException);

    const expense = await store.expense('o1', { propertyId: null, description: 'Cleaning', date: '2027-05-05', amountCents: 3000 });
    await store.editExpense('o1', expense.id, { amountCents: 3500 });
    assert.deepEqual((await store.expensesFind('o1', {}, 1, 20))[0], { id: expense.id, propertyId: null, description: 'Cleaning', date: '2027-05-05', amountCents: 3500 });
    await assert.rejects(() => store.editExpense('o2', expense.id, { amountCents: 1 }), NotFoundException);
  } finally { await pool.end(); }
});

test('reports summary matches the dashboard formulas and range filters', async () => {
  const { pool, store } = await seeded();
  try {
    const garden = (await store.apartmentsList('o1', 1, 10))[0].id as string;
    const b1 = await store.saveBooking('o1', { propertyId: garden, guest: 'A', contact: '', checkIn: '2027-03-01', checkOut: '2027-03-05', priceCents: 10000, paymentStatus: 'paid', notes: '' });
    await store.saveBooking('o1', { propertyId: garden, guest: 'B', contact: '', checkIn: '2027-04-01', checkOut: '2027-04-05', priceCents: 70000, paymentStatus: 'unpaid', notes: '' });
    const canceled = await store.saveBooking('o1', { propertyId: garden, guest: 'C', contact: '', checkIn: '2027-03-10', checkOut: '2027-03-12', priceCents: 90000, paymentStatus: 'unpaid', notes: '' });
    await store.cancel('o1', canceled.id);
    await store.payment('o1', { bookingId: b1.id, date: '2027-03-02', amountCents: 4000 });
    await store.payment('o1', { bookingId: b1.id, date: '2027-05-02', amountCents: 6000 });
    await store.expense('o1', { propertyId: garden, description: 'Fix', date: '2027-03-15', amountCents: 1500 });
    assert.deepEqual(await store.reportsSummary('o1', '2027-01-01', '2027-03-31'), { bookingValueCents: 10000, paymentsCents: 4000, expensesCents: 1500, cashFlowCents: 2500, period: { from: '2027-01-01', to: '2027-03-31' } });
    assert.deepEqual(await store.reportsSummary('o2', '2027-01-01', '2027-12-31'), { bookingValueCents: 0, paymentsCents: 0, expensesCents: 0, cashFlowCents: 0, period: { from: '2027-01-01', to: '2027-12-31' } });
    assert.deepEqual((await store.paymentsFind('o1', { from: '2027-04-01', to: '2027-12-31' }, 1, 20)).map(p => p.amountCents), [6000]);
    assert.equal((await store.paymentsFind('o1', { bookingId: b1.id }, 2, 1)).length, 1);
  } finally { await pool.end(); }
});

test('idempotent writes replay the first result, reject mismatched args, and roll back on failure', async () => {
  const { pool, store } = await seeded();
  try {
    const garden = (await store.apartmentsList('o1', 1, 10))[0].id as string;
    const args: Parameters<PostgresBookingStore['saveBooking']>[1] = { propertyId: garden, guest: 'Ann', contact: '', checkIn: '2027-05-01', checkOut: '2027-05-04', priceCents: 1000, paymentStatus: 'unpaid', notes: '' };
    const first = await runIdempotent(store, 'o1', 'bookings_create', 'key-1', args, client => store.saveBooking('o1', args, undefined, client));
    const second = await runIdempotent(store, 'o1', 'bookings_create', 'key-1', args, client => store.saveBooking('o1', args, undefined, client));
    assert.deepEqual(second, first);
    assert.equal((await store.bookingsFind('o1', { includeCanceled: true }, 1, 20)).length, 1);
    // Same key for another owner is independent; same key with different args is a conflict.
    const other = await runIdempotent(store, 'o2', 'bookings_create', 'key-1', { ...args, guest: 'Zed' }, () => Promise.resolve({ id: 'o2-booking' }));
    assert.deepEqual(other, { id: 'o2-booking' });
    // Normalization order is irrelevant; values are not.
    assert.equal(hashArgs({ a: 1, b: 2 }), hashArgs({ b: 2, a: 1 }));
    await assert.rejects(() => runIdempotent(store, 'o1', 'bookings_create', 'key-1', { ...args, guest: 'Bob' }, () => Promise.resolve({ id: 'nope' })), ConflictException);

    // A failed write rolls back on the same client, with no COMMIT and no pool-level writes.
    // pg-mem does not undo rows on ROLLBACK, so this checks the transaction statements and routing.
    const log: string[] = [];
    const spy = new Proxy(pool, {
      get(target, property, receiver) {
        if (property === 'query') return (text: string, values?: unknown[]) => { log.push('pool:' + text.split(' ')[0]); return target.query(text, values); };
        if (property === 'connect') return async () => {
          const client = await target.connect();
          return new Proxy(client, {
            get(clientTarget, clientProperty, clientReceiver) {
              if (clientProperty === 'query') return (text: string, values?: unknown[]) => { log.push('client:' + text.split(' ')[0]); return clientTarget.query(text, values); };
              if (clientProperty === 'release') return () => { log.push('release'); clientTarget.release(); };
              const value = Reflect.get(clientTarget, clientProperty, clientReceiver);
              return typeof value === 'function' ? value.bind(clientTarget) : value;
            },
          });
        };
        return Reflect.get(target, property, receiver);
      },
    });
    const spied = new PostgresBookingStore(spy);
    await assert.rejects(() => runIdempotent(spied, 'o1', 'apartments_add', 'key-fail', { name: 'Spare' }, async client => {
      await spied.property('o1', { name: 'Spare', address: '', notes: '' }, undefined, client);
      throw new Error('simulated failure');
    }), /simulated failure/);
    assert.deepEqual(log, ['client:BEGIN', 'client:INSERT', 'client:INSERT', 'client:ROLLBACK', 'release']);

    // Real PostgreSQL rolls the key row back too, so the same key succeeds on retry; pg-mem cannot show that.
  } finally { await pool.end(); }
});

test('connection tokens are stored hashed, resolve to one owner, and regenerate revokes the old token', async () => {
  const { pool } = await seeded();
  try {
    const tokens = new McpTokenStore(pool);
    assert.deepEqual(await tokens.status('o1'), { connected: false, createdAt: null });
    const first = await tokens.issue('o1');
    assert.match(first, /^stay_mcp_[A-Za-z0-9_-]{43}$/);
    assert.equal(await tokens.resolve(first), 'o1');
    assert.equal(await tokens.resolve('stay_mcp_wrong'), undefined);
    const stored = await pool.query('SELECT token_hash FROM staybook_mcp_connections WHERE owner_id=$1', ['o1']);
    assert.equal(stored.rows[0].token_hash, hashToken(first));
    assert.notEqual(stored.rows[0].token_hash, first);
    assert.equal(typeof (await tokens.status('o1')).createdAt, 'string');

    const second = await tokens.issue('o1');
    assert.equal(await tokens.resolve(first), undefined);
    assert.equal(await tokens.resolve(second), 'o1');
    assert.equal(await tokens.resolve(await tokens.issue('o2')), 'o2');
    assert.equal(await tokens.resolve(second), 'o1');
  } finally { await pool.end(); }
});
