import {
  bookingConversation,
  friendlyMessage,
  isAbandonRequest,
} from '../src/booking/booking-conversation';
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

test('an informal paid stay retains the guest, amount and departure even if AI only asks for an apartment', () => {
  const context = { properties: [studio, { id: 'other', name: 'Studio 2' }], bookings: [] };
  const text = 'Alex will stay in the apartment, he payed 100$, he will leave tomorrow';
  for (const input of [
    null,
    { ...stay, guest: 'Alex', priceCents: null, paymentStatus: 'unpaid' as const },
  ]) {
    const result = bookingConversation(input, context, text, '2026-12-31');
    assert.ok('bookingDraft' in result);
    assert.equal(result.bookingDraft.guest, 'Alex');
    assert.equal(result.bookingDraft.priceCents, 10000);
    assert.equal(result.bookingDraft.paymentStatus, 'paid');
    assert.equal(result.bookingDraft.checkOut, '2027-01-01');
    assert.equal(result.bookingDraft.propertyId, '');
    assert.doesNotMatch(result.message, /ID|price/i);
  }
});

test('follow-up edits merge into the pending draft and preserve untouched fields', () => {
  const pending = { ...stay, propertyId: 'studio', guest: 'Alex', priceCents: 15000 };
  const context2 = { properties: [studio, { id: 'loft', name: 'Loft' }], bookings: [] };
  const update = { ...stay, propertyId: null, guest: '', priceCents: 20000 };
  const result = bookingConversation(
    update,
    context2,
    'change price to 200',
    '2026-12-31',
    false,
    pending,
  );
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    data: {
      propertyId: 'studio',
      guest: 'Alex',
      contact: '',
      checkIn: '2026-12-31',
      checkOut: '2027-01-01',
      priceCents: 20000,
      paymentStatus: 'paid',
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('follow-up explicitly changing apartment still uses the ambiguity guard', () => {
  const pending = { ...stay, propertyId: 'studio' };
  const context2 = { properties: [studio, { id: 'studio2', name: 'Studio 2' }], bookings: [] };
  const result = bookingConversation(
    { ...stay, propertyId: 'studio2' },
    context2,
    'change to the studio',
    '2026-12-31',
    false,
    pending,
  );
  assert.ok('bookingDraft' in result);
  assert.equal(result.bookingDraft?.propertyId, '');
});

test('existing booking edits keep existingBookingId and checkoutTime in the draft', () => {
  const pending = {
    ...stay,
    existingBookingId: 'prior',
    propertyId: 'studio',
    priceCents: null,
    checkoutTime: '11:00 AM',
  };
  const result = bookingConversation(
    { ...stay, existingBookingId: 'prior', propertyId: 'studio', guest: 'Alex', priceCents: null },
    { ...context, bookings: [{ id: 'prior', canceled: 0 }] },
    'guest is Alex',
    '2026-12-31',
    false,
    pending,
  );
  assert.ok('bookingDraft' in result);
  assert.equal(result.bookingDraft?.existingBookingId, 'prior');
  assert.equal(result.bookingDraft?.guest, 'Alex');
  assert.equal(result.bookingDraft?.checkoutTime, '11:00 AM');
});

test('existing booking follow-up keeps the booking id through confirmation data', () => {
  const pending = { ...stay, existingBookingId: 'prior', propertyId: 'studio' };
  const update = { ...stay, existingBookingId: null, propertyId: null, guest: '', priceCents: 20000 };
  const result = bookingConversation(
    update,
    { ...context, bookings: [{ id: 'prior', canceled: 0 }] },
    'change price to 200',
    '2026-12-31',
    false,
    pending,
  );
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    id: 'prior',
    data: {
      propertyId: 'studio',
      guest: 'Example Guest',
      contact: '',
      checkIn: '2026-12-31',
      checkOut: '2027-01-01',
      priceCents: 20000,
      paymentStatus: 'paid',
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('abandon phrases are recognized but saved-booking cancellation is not', () => {
  for (const text of ['abandon booking', 'discard this draft', 'never mind', 'start over'])
    assert.equal(isAbandonRequest(text), true, text);
  for (const text of ['cancel Alex booking', 'Alex will stay tonight', 'change price to 200'])
    assert.equal(isAbandonRequest(text), false, text);
});

test('a deposit is not a booking total and record identifiers stay out of replies', () => {
  const result = bookingConversation(
    null,
    context,
    'Alex will stay tonight, paid $20 deposit',
    '2026-12-31',
  );
  assert.ok('bookingDraft' in result);
  assert.equal(result.bookingDraft.priceCents, null);
  assert.equal(result.bookingDraft.paymentStatus, 'unpaid');
  const id = 'e65e9d11-7800-45e0-bddb-3b0b410bff89';
  assert.equal(
    friendlyMessage('Staying at ' + id, { properties: [{ id, name: 'Loft' }], bookings: [] }),
    'Staying at Loft',
  );
});
