import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';
import { testPool } from './postgres-fixture';

test('bookings are isolated and reject overlapping stays while allowing same-day turnover', async () => {
  const pool = testPool();
  const store = new PostgresBookingStore(pool);
  try {
    const apartment = await store.property('alice', { name: 'Garden', address: '', notes: '' });
    const data = { propertyId: apartment.id, guest: 'Alex', contact: '', checkIn: '2027-06-10', checkOut: '2027-06-14', priceCents: 80000, paymentStatus: 'unpaid' as const, notes: '' };
    const reservation = await store.saveBooking('alice', data);
    assert.equal((await store.list('bob')).bookings.length, 0);
    await assert.rejects(store.saveBooking('bob', data));
    await assert.rejects(store.saveBooking('alice', { ...data, checkIn: '2027-06-13', checkOut: '2027-06-15' }));
    await store.saveBooking('alice', { ...data, checkIn: '2027-06-14', checkOut: '2027-06-16' });
    await assert.rejects(store.cancel('bob', reservation.id));
    await store.cancel('alice', reservation.id);
    await store.saveBooking('alice', data);
  } finally { await pool.end(); }
});

test('edits and payments stay within the owner account', async () => {
  const pool = testPool();
  const store = new PostgresBookingStore(pool);
  try {
    const property = await store.property('alice', { name: 'Garden', address: '', notes: '' });
    const input = { propertyId: property.id, guest: 'Guest', contact: '', checkIn: '2027-01-01', checkOut: '2027-01-02', priceCents: 10000, paymentStatus: 'partial' as const, notes: '' };
    const booking = await store.saveBooking('alice', input);
    await assert.rejects(store.property('bob', { name: 'Stolen', address: '', notes: '' }, property.id));
    await assert.rejects(store.payment('bob', { bookingId: booking.id, date: '2027-01-01', amountCents: 5000 }));
    await store.payment('alice', { bookingId: booking.id, date: '2027-01-01', amountCents: 5000 });
    assert.equal((await store.list('alice')).payments.length, 1);
    assert.equal((await store.list('bob')).payments.length, 0);
  } finally { await pool.end(); }
});
