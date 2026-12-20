import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'staybook-persistence-'));
process.env.LOCAL_PREVIEW = 'true';
process.env.DB_PATH = join(directory, 'app.sqlite');
const { BookingStore } = require('../src/booking/booking.store') as typeof import('../src/booking/booking.store');

test('owner records survive restarting storage and remain isolated', () => {
  const first = new BookingStore();
  try {
    const property = first.property('google:alice', { name: 'Garden', address: '', notes: '' });
    first.saveBooking('google:alice', { propertyId: property.id, guest: 'Guest', contact: '', checkIn: '2027-06-10', checkOut: '2027-06-12', priceCents: 50000, paymentStatus: 'unpaid', notes: '' });
  } finally { first.onModuleDestroy(); }
  const reopened = new BookingStore();
  try {
    assert.equal(reopened.list('google:alice').properties.length, 1);
    assert.equal(reopened.list('google:alice').bookings.length, 1);
    assert.equal(reopened.list('google:bob').properties.length, 0);
    assert.equal(reopened.list('google:bob').bookings.length, 0);
  } finally { reopened.onModuleDestroy(); rmSync(directory, { recursive: true, force: true }); }
});
