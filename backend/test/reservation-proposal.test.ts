import {
  bookingConversation,
  bookingSelection,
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
  assert.equal(choices.message, 'Which apartment is this stay for?');
  assert.deepEqual(choices.choices, {
    field: 'propertyId',
    options: [
      { label: 'Studio', value: 'studio' },
      { label: 'Loft', value: 'loft' },
    ],
  });
  assert.equal(
    prepareReservation({ ...stay, priceCents: null }, context).message,
    'What is the total booking price in USD?',
  );
  assert.equal(
    prepareReservation({ ...stay, checkOut: stay.checkIn }, context).message,
    'Checkout must be after check-in. What date is check-out?',
  );
  assert.equal(prepareReservation({ ...stay, propertyId: 'unknown' }, context).action, 'none');
});

test('an unrecognized edit never becomes a new stay and known edits retain their id', () => {
  const edit = { ...stay, existingBookingId: 'prior', propertyId: studio.id };
  assert.equal(prepareReservation(edit, context).action, 'none');
  const proposal = prepareReservation(edit, { ...context, bookings: [{ id: 'prior', canceled: 0 }] });
  assert.equal(JSON.parse(proposal.data).id, 'prior');
});

test('missing details are asked one at a time without a form', () => {
  const blank = { ...stay, guest: '', checkIn: '', checkOut: '', priceCents: null };
  assert.equal(prepareReservation(blank, context).message, 'What name should I put on the booking?');
  assert.equal(
    prepareReservation({ ...blank, guest: 'Alex' }, context).message,
    'What date is check-in?',
  );
  assert.equal(
    prepareReservation({ ...blank, guest: 'Alex', checkIn: '2026-12-31' }, context).message,
    'What date is check-out?',
  );
  assert.equal(
    prepareReservation({ ...blank, guest: 'Alex', checkIn: '2026-12-31', checkOut: '2027-01-01' }, context).message,
    'What is the total booking price in USD?',
  );
});

test('apartments unavailable for the stay are excluded from choices and conflicts ask again', () => {
  const loft = { id: 'loft', name: 'Loft' };
  const busyContext = {
    properties: [studio, loft],
    bookings: [
      {
        id: 'old',
        canceled: 0,
        propertyId: 'studio',
        checkIn: '2026-12-30',
        checkOut: '2027-01-02',
      },
    ],
  };
  const conflict = prepareReservation({ ...stay, propertyId: 'studio' }, busyContext);
  assert.equal(conflict.action, 'none');
  assert.equal(conflict.message, 'That apartment is already booked for those dates. Which apartment should I use?');
  assert.deepEqual(conflict.choices, {
    field: 'propertyId',
    options: [{ label: 'Loft', value: 'loft' }],
  });
  const allBusy = {
    ...busyContext,
    bookings: [
      ...busyContext.bookings,
      { id: 'other', canceled: 0, propertyId: 'loft', checkIn: '2026-12-30', checkOut: '2027-01-02' },
    ],
  };
  const noOptions = prepareReservation({ ...stay, propertyId: 'studio' }, allBusy);
  assert.equal(noOptions.action, 'none');
  assert.equal(noOptions.message, 'That apartment is already booked for those dates. What other dates should I use?');
  assert.equal(noOptions.choices, undefined);
  const choiceContext = {
    ...busyContext,
    bookings: [],
  };
  const options = bookingConversation(
    { ...stay, propertyId: null, guest: '', checkIn: '2026-12-31', checkOut: '' },
    choiceContext,
    'Alex will stay December 31',
    '2026-12-31',
  );
  assert.ok('choices' in options);
  assert.deepEqual(options.choices, {
    field: 'propertyId',
    options: [
      { label: 'Studio', value: 'studio' },
      { label: 'Loft', value: 'loft' },
    ],
  });
});

test('editing a booking ignores its own stay when checking apartment conflicts', () => {
  const editContext = {
    properties: [studio, { id: 'loft', name: 'Loft' }],
    bookings: [
      {
        id: 'prior',
        canceled: 0,
        propertyId: 'studio',
        checkIn: '2026-12-31',
        checkOut: '2027-01-01',
      },
    ],
  };
  const result = prepareReservation(
    { ...stay, existingBookingId: 'prior', propertyId: 'studio' },
    editContext,
  );
  assert.equal(result.action, 'reservation');
  assert.equal(JSON.parse(result.data).id, 'prior');
});

test('selecting an exact apartment id bypasses the shared-prefix ambiguity guard', () => {
  const records = {
    properties: [
      { id: 't1', name: "Taylor's apartment" },
      { id: 't2', name: "Taylor's apartment 2" },
    ],
    bookings: [],
  };
  const pending = { ...stay, propertyId: null, guest: 'Alex', checkIn: '2027-04-12', checkOut: '2027-04-13' };
  const result = bookingSelection(
    pending,
    { field: 'propertyId', value: 't2' },
    records,
    "Taylor's apartment 2",
    '2026-12-31',
  );
  assert.equal(result.action, 'reservation');
  assert.equal(JSON.parse(result.data).data.propertyId, 't2');
  const incomplete = bookingSelection(
    { ...pending, priceCents: null },
    { field: 'propertyId', value: 't2' },
    records,
    "Taylor's apartment 2",
    '2026-12-31',
  );
  assert.equal(incomplete.action, 'none');
  assert.equal(incomplete.message, 'What is the total booking price in USD?');
  assert.equal(incomplete.bookingDraft?.propertyId, 't2');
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
    assert.deepEqual(result.choices, {
      field: 'propertyId',
      options: [
        { label: 'Studio', value: 'studio' },
        { label: 'Studio 2', value: 'other' },
      ],
    });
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
