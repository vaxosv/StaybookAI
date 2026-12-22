import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareReservation, reservationDraft } from '../src/booking/reservation-proposal';

const studio = { id: 'studio', name: 'Studio' };
const context = { properties: [studio], bookings: [] };
const stay = reservationDraft.parse({
  existingBookingId: null,
  propertyId: null,
  guest: 'Example Guest',
  contact: '',
  checkIn: '2026-12-31',
  checkOut: '2027-01-01',
  checkoutTime: '11:00 AM',
  priceCents: 10000,
  paymentStatus: 'paid',
  notes: '',
});

test('a paid overnight stay becomes a reviewable new reservation with a checkout note', () => {
  const result = prepareReservation(stay, context);
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    data: {
      propertyId: 'studio',
      guest: 'Example Guest',
      contact: '',
      checkIn: '2026-12-31',
      checkOut: '2027-01-01',
      paymentStatus: 'paid',
      priceCents: 10000,
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('ambiguous apartments and missing booking details prompt a follow-up instead of a write', () => {
  const choices = prepareReservation(stay, {
    ...context,
    properties: [studio, { id: 'loft', name: 'Loft' }],
  });
  assert.equal(choices.action, 'none');
  assert.match(choices.message, /Studio, Loft/);
  assert.match(prepareReservation({ ...stay, priceCents: null }, context).message, /price/);
  assert.match(prepareReservation({ ...stay, checkOut: stay.checkIn }, context).message, /dates/);
  assert.equal(prepareReservation({ ...stay, propertyId: 'unknown' }, context).action, 'none');
});

test('an unrecognized edit never becomes a new stay and known edits retain their id', () => {
  const edit = { ...stay, existingBookingId: 'prior', propertyId: studio.id };
  assert.equal(prepareReservation(edit, context).action, 'none');
  const proposal = prepareReservation(edit, { ...context, bookings: [{ id: 'prior', canceled: 0 }] });
  assert.equal(JSON.parse(proposal.data).id, 'prior');
});
