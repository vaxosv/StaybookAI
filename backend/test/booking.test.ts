import { test } from 'node:test';
import { strict as assert } from 'node:assert';
process.env.LOCAL_PREVIEW = 'true';
process.env.DB_PATH = ':memory:';
const { BookingStore } = require('../src/booking/booking.store') as typeof import('../src/booking/booking.store');

test('bookings are isolated and reject overlapping stays but allow same-day turnover', () => {
  const store = new BookingStore();
  try {
    const apartment = store.property('alice', {name:'Garden',address:'',notes:''});
    const data = {propertyId:apartment.id,guest:'Alex',contact:'',checkIn:'2027-06-10',checkOut:'2027-06-14',priceCents:80000,paymentStatus:'unpaid' as const,notes:''};
    const reservation = store.saveBooking('alice',data);
    assert.equal(store.list('bob').bookings.length,0);
    assert.throws(()=>store.saveBooking('bob',data));
    assert.throws(()=>store.saveBooking('alice',{...data,checkIn:'2027-06-13',checkOut:'2027-06-15'}));
    store.saveBooking('alice',{...data,checkIn:'2027-06-14',checkOut:'2027-06-16'});
    assert.throws(()=>store.cancel('bob',reservation.id));
    store.cancel('alice',reservation.id);
    store.saveBooking('alice',data);
  } finally {store.onModuleDestroy();}
});

test('edits and payments stay within the owner account', () => {
  const store = new BookingStore();
  try {
    const property = store.property('alice', { name: 'Garden', address: '', notes: '' });
    const input = { propertyId: property.id, guest: 'Guest', contact: '', checkIn: '2027-01-01', checkOut: '2027-01-02', priceCents: 10000, paymentStatus: 'partial' as const, notes: '' };
    const booking = store.saveBooking('alice', input);
    assert.throws(() => store.property('bob', { name: 'Stolen', address: '', notes: '' }, property.id));
    assert.throws(() => store.payment('bob', { bookingId: booking.id, date: '2027-01-01', amountCents: 5000 }));
    store.payment('alice', { bookingId: booking.id, date: '2027-01-01', amountCents: 5000 });
    assert.equal(store.list('alice').payments.length, 1);
    assert.equal(store.list('bob').payments.length, 0);
  } finally { store.onModuleDestroy(); }
});
