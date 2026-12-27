import test from 'node:test';
import assert from 'node:assert/strict';
import { apartmentOptions } from '../src/assistant/proposals/apartment-options';
import { reservationDraft } from '../src/assistant/proposals/reservation-proposal';

const draft = reservationDraft.parse({
  existingBookingId: null,
  propertyId: null,
  guest: 'Lulu',
  contact: '',
  checkIn: '2026-12-24',
  checkOut: '2026-12-26',
  checkoutTime: '',
  priceCents: null,
  paymentStatus: 'unpaid',
  notes: '',
});

test('availability uses structured dates and offers only free apartments', () => {
  const records = {
    properties: [
      { id: 'central', name: 'Central' },
      { id: 'tbilisi', name: 'Tbilisi' },
      { id: 'busy', name: 'Busy' },
    ],
    bookings: [
      {
        id: 'occupied',
        canceled: 0,
        propertyId: 'busy',
        checkIn: '2026-12-25',
        checkOut: '2026-12-27',
      },
    ],
  };
  const result = apartmentOptions({ ...draft, propertyId: 'central' }, records);
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Central', value: 'central' },
      { label: 'Tbilisi', value: 'tbilisi' },
    ],
  });
  assert.ok('bookingDraft' in result && result.bookingDraft);
  assert.equal(result.bookingDraft.propertyId, '');
  assert.equal(result.bookingDraft.guest, 'Lulu');
  assert.equal(result.bookingDraft.checkIn, '2026-12-24');
  assert.equal(result.bookingDraft.checkOut, '2026-12-26');
});

test('availability choices appear before asking for a guest name', () => {
  const records = {
    properties: [
      { id: 'a', name: 'Central' },
      { id: 'b', name: 'Tbilisi' },
    ],
    bookings: [],
  };
  const result = apartmentOptions({ ...draft, guest: '', checkIn: '', checkOut: '' }, records);
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Central', value: 'a' },
      { label: 'Tbilisi', value: 'b' },
    ],
  });
  assert.equal(result.bookingDraft?.guest, '');
});

test('availability keeps pending draft details and resets only the apartment', () => {
  const records = {
    properties: [
      { id: 'a', name: 'Central' },
      { id: 'b', name: 'Tbilisi' },
    ],
    bookings: [],
  };
  const pending = {
    ...draft,
    propertyId: 'a',
    contact: 'lulu@example.com',
    checkOut: '2026-12-27',
    checkoutTime: '11:00 AM',
    priceCents: 15000,
    paymentStatus: 'paid' as const,
    notes: 'Late arrival',
  };
  const result = apartmentOptions(null, records, pending);
  assert.ok('bookingDraft' in result && result.bookingDraft);
  assert.equal(result.bookingDraft.guest, 'Lulu');
  assert.equal(result.bookingDraft.contact, 'lulu@example.com');
  assert.equal(result.bookingDraft.checkIn, '2026-12-24');
  assert.equal(result.bookingDraft.checkOut, '2026-12-27');
  assert.equal(result.bookingDraft.checkoutTime, '11:00 AM');
  assert.equal(result.bookingDraft.priceCents, 15000);
  assert.equal(result.bookingDraft.paymentStatus, 'paid');
  assert.match(result.bookingDraft.notes, /Late arrival/);
  assert.equal(result.bookingDraft.propertyId, '');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Central', value: 'a' },
      { label: 'Tbilisi', value: 'b' },
    ],
  });
});
