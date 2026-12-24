import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingConversation,
  bookingSelection,
  friendlyMessage,
} from '../src/booking/booking-conversation';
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

test('a complete structured reservation becomes a reviewable proposal', () => {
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
  const options = bookingConversation(
    { ...stay, propertyId: null, guest: 'Alex', checkIn: '2026-12-31', checkOut: '' },
    { ...busyContext, bookings: [] },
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

test('booking conversation merges an AI draft with the pending booking', () => {
  const pending = {
    ...stay,
    propertyId: 'studio',
    guest: 'Alex',
    contact: 'alex@example.com',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '11:00 AM',
    priceCents: 15000,
    paymentStatus: 'paid' as const,
    notes: 'Late arrival',
  };
  const draft = {
    ...stay,
    existingBookingId: null,
    propertyId: null,
    guest: 'Alex Morgan',
    contact: '',
    checkIn: '',
    checkOut: '',
    checkoutTime: '',
    priceCents: 20000,
    paymentStatus: 'paid' as const,
    notes: '',
  };
  const result = bookingConversation(draft, context, pending);
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    data: {
      propertyId: 'studio',
      guest: 'Alex Morgan',
      contact: 'alex@example.com',
      checkIn: '2027-04-12',
      checkOut: '2027-04-13',
      priceCents: 20000,
      paymentStatus: 'paid',
      notes: 'Late arrival\nCheckout: 11:00 AM',
    },
  });
});

test('updated notes and contact from the AI draft replace pending values', () => {
  const pending = {
    ...stay,
    propertyId: 'studio',
    guest: 'Alex',
    contact: 'old@example.com',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '',
    priceCents: 10000,
    paymentStatus: 'unpaid' as const,
    notes: 'Old note',
  };
  const draft = {
    ...pending,
    notes: 'He is a nice person',
    contact: '9808298485',
  };
  const result = bookingConversation(draft, context, pending);
  assert.equal(result.action, 'reservation');
  assert.equal(JSON.parse(result.data).data.notes, 'He is a nice person');
  assert.equal(JSON.parse(result.data).data.contact, '9808298485');
});

test('booking conversation keeps the existing booking id and pending fields when omitted', () => {
  const pending = {
    ...stay,
    existingBookingId: 'prior',
    propertyId: 'studio',
    guest: 'Alex',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '11:00 AM',
    priceCents: null,
    paymentStatus: 'unpaid' as const,
    notes: '',
  };
  const draft = {
    ...stay,
    existingBookingId: null,
    propertyId: null,
    guest: 'Alex',
    contact: '',
    checkIn: '',
    checkOut: '',
    checkoutTime: '',
    priceCents: 20000,
    paymentStatus: 'unpaid' as const,
    notes: '',
  };
  const result = bookingConversation(
    draft,
    { ...context, bookings: [{ id: 'prior', canceled: 0 }] },
    pending,
  );
  assert.equal(result.action, 'reservation');
  assert.deepEqual(JSON.parse(result.data), {
    id: 'prior',
    data: {
      propertyId: 'studio',
      guest: 'Alex',
      contact: '',
      checkIn: '2027-04-12',
      checkOut: '2027-04-13',
      priceCents: 20000,
      paymentStatus: 'unpaid',
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('booking conversation asks the next missing question from the structured draft', () => {
  const pending = {
    ...stay,
    propertyId: 'studio',
    guest: 'Alex',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid' as const,
    notes: '',
  };
  const result = bookingConversation(null, context, pending);
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'What is the total booking price in USD?');
  assert.equal(result.bookingDraft?.propertyId, 'studio');
  assert.equal(result.bookingDraft?.guest, 'Alex');
  assert.equal(result.bookingDraft?.priceCents, null);
  const empty = bookingConversation(null, context);
  assert.equal(empty.action, 'none');
  assert.equal(empty.message, 'What name should I put on the booking?');
});

test('selecting an exact apartment id bypasses shared-prefix ambiguity and continues', () => {
  const records = {
    properties: [
      { id: 't1', name: "Taylor's apartment" },
      { id: 't2', name: "Taylor's apartment 2" },
    ],
    bookings: [],
  };
  const pending = {
    ...stay,
    propertyId: null,
    guest: 'Alex',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
  };
  const result = bookingSelection(pending, { field: 'propertyId', value: 't2' }, records);
  assert.equal(result.action, 'reservation');
  assert.equal(JSON.parse(result.data).data.propertyId, 't2');
  const incomplete = bookingSelection(
    { ...pending, priceCents: null },
    { field: 'propertyId', value: 't2' },
    records,
  );
  assert.equal(incomplete.action, 'none');
  assert.equal(incomplete.message, 'What is the total booking price in USD?');
  assert.equal(incomplete.bookingDraft?.propertyId, 't2');
});

test('friendly messages replace internal record identifiers', () => {
  const id = 'e65e9d11-7800-45e0-bddb-3b0b410bff89';
  assert.equal(
    friendlyMessage('Staying at ' + id, { properties: [{ id, name: 'Loft' }], bookings: [] }),
    'Staying at Loft',
  );
});
