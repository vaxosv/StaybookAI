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
  assert.equal(optionContext('give me options', [{ role: 'user', text: 'Summarize expenses' }]), null);
});
