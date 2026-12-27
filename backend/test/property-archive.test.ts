import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';
import { testPool } from './postgres-fixture';

test('archiving hides an apartment from active lists while preserving archived records and owner isolation', async () => {
  const pool = testPool();
  const store = new PostgresBookingStore(pool);
  try {
    const apartment = await store.property('alice', {
      name: 'Garden',
      address: '1 Main Street',
      notes: 'Quiet courtyard',
    });
    await assert.rejects(store.archiveProperty('bob', apartment.id), /Apartment not found\./);
    await store.archiveProperty('alice', apartment.id);

    const alice = await store.list('alice');
    assert.deepEqual(alice.properties, []);
    assert.deepEqual(alice.archivedProperties, [
      { id: apartment.id, name: 'Garden', address: '1 Main Street', notes: 'Quiet courtyard' },
    ]);
    assert.deepEqual((await store.list('bob')).properties, []);
    assert.deepEqual((await store.list('bob')).archivedProperties, []);
    await assert.rejects(store.archiveProperty('alice', apartment.id), /Apartment not found\./);
    await assert.rejects(
      store.property('alice', { name: 'Renamed', address: '', notes: '' }, apartment.id),
      /Apartment not found\./,
    );
  } finally {
    await pool.end();
  }
});

test('archiving keeps active bookings manageable while blocking new or moved stays on archived apartments', async () => {
  const pool = testPool();
  const store = new PostgresBookingStore(pool);
  try {
    const garden = await store.property('alice', { name: 'Garden', address: '', notes: '' });
    const loft = await store.property('alice', { name: 'Loft', address: '', notes: '' });
    const data = {
      propertyId: garden.id,
      guest: 'Alex',
      contact: '',
      checkIn: '2027-06-10',
      checkOut: '2027-06-14',
      priceCents: 50000,
      paymentStatus: 'unpaid' as const,
      notes: '',
    };
    const booking = await store.saveBooking('alice', data);
    const secondBooking = await store.saveBooking('alice', {
      ...data,
      checkIn: '2027-07-01',
      checkOut: '2027-07-03',
    });
    await store.archiveProperty('alice', garden.id);

    const listed = (await store.list('alice')).bookings.find((item) => item.id === booking.id);
    assert.equal(listed?.propertyId, garden.id);
    assert.equal(listed?.canceled, 0);

    await store.cancel('alice', booking.id);
    const canceledWhileArchived = (await store.list('alice')).bookings.find(
      (item) => item.id === booking.id,
    );
    assert.equal(canceledWhileArchived?.propertyId, garden.id);
    assert.equal(canceledWhileArchived?.canceled, 1);

    await store.saveBooking('alice', { ...data, guest: 'Alex Updated' }, secondBooking.id);
    const updated = (await store.list('alice')).bookings.find(
      (item) => item.id === secondBooking.id,
    );
    assert.equal(updated?.guest, 'Alex Updated');
    assert.equal(updated?.propertyId, garden.id);

    await assert.rejects(store.saveBooking('alice', { ...data, guest: 'New Guest' }), /Apartment not found\./);

    await store.saveBooking(
      'alice',
      { ...data, propertyId: loft.id, guest: 'Moved Guest' },
      secondBooking.id,
    );
    const moved = (await store.list('alice')).bookings.find(
      (item) => item.id === secondBooking.id,
    );
    assert.equal(moved?.propertyId, loft.id);
    assert.equal(moved?.guest, 'Moved Guest');
    await assert.rejects(
      store.saveBooking('alice', { ...data, propertyId: garden.id }, secondBooking.id),
      /Apartment not found\./,
    );
  } finally {
    await pool.end();
  }
});
