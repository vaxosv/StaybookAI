import test from 'node:test';
import assert from 'node:assert/strict';
import { apartmentOptions, optionContext } from '../src/booking/apartment-options';

test('availability and a later request for options carry the guest and date into a picker', () => {
  const original = 'Lulu wants to sashay after tomorrow, do we ahve apartments?';
  const records = {
    properties: [
      { id: 'a', name: 'Central' },
      { id: 'b', name: 'Tbilisi' },
    ],
    bookings: [],
  };
  assert.equal(optionContext(original, []), original);
  const text = optionContext('give me options', [
    { role: 'user', text: original },
    { role: 'assistant', text: 'Which apartment?' },
    { role: 'user', text: 'yes he will stau one of them' },
  ]);
  assert.equal(text, original);
  const result = apartmentOptions(null, records, text, '2026-12-22');
  assert.ok('bookingDraft' in result && result.bookingDraft);
  assert.equal(result.bookingDraft.guest, 'Lulu');
  assert.equal(result.bookingDraft.checkIn, '2026-12-24');
  assert.equal(result.bookingDraft.checkOut, '');
  assert.equal(result.bookingDraft.propertyId, '');
  assert.equal(result.bookingDraft.priceCents, null);
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Central', value: 'a' },
      { label: 'Tbilisi', value: 'b' },
    ],
  });
  assert.equal(optionContext('give me options', [{ role: 'user', text: 'Summarize expenses' }]), null);
});

test('availability choices appear before asking for a guest name', () => {
  const records = {
    properties: [
      { id: 'a', name: 'Central' },
      { id: 'b', name: 'Tbilisi' },
    ],
    bookings: [],
  };
  const result = apartmentOptions(null, records, 'Find available apartments', '2026-12-22');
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
    existingBookingId: null,
    propertyId: 'a',
    guest: 'Lulu',
    contact: 'lulu@example.com',
    checkIn: '2026-12-24',
    checkOut: '2026-12-27',
    checkoutTime: '11:00 AM',
    priceCents: 15000,
    paymentStatus: 'paid' as const,
    notes: 'Late arrival',
  };
  const result = apartmentOptions(null, records, 'which apartments are available', '2026-12-22', pending);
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
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Central', value: 'a' },
      { label: 'Tbilisi', value: 'b' },
    ],
  });
});
