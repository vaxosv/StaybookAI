import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';
import { testPool } from './postgres-fixture';

test('owner records remain isolated across repository instances', async () => {
  const pool = testPool();
  try {
    const first = new PostgresBookingStore(pool);
    const id = (await first.property('alice', { name: 'Garden', address: '', notes: '' })).id;
    const reopened = new PostgresBookingStore(pool);
    assert.equal((await reopened.list('alice')).properties[0].id, id);
    assert.equal((await reopened.list('bob')).properties.length, 0);
  } finally { await pool.end(); }
});
