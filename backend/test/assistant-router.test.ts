import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProposal } from '../src/assistant/proposals/validate-proposal';
import { reservationDraft } from '../src/assistant/proposals/reservation-proposal';

const stay = reservationDraft.parse({
  existingBookingId: null,
  propertyId: 'studio',
  guest: 'Alex',
  contact: '',
  checkIn: '2027-04-12',
  checkOut: '2027-04-13',
  checkoutTime: '',
  priceCents: null,
  paymentStatus: 'unpaid',
  notes: '',
});

const records = {
  properties: [
    { id: 'studio', name: 'Studio', address: '', notes: '' },
    { id: 'loft', name: 'Loft', address: '', notes: '' },
  ],
  archivedProperties: [],
  bookings: [],
  payments: [],
  expenses: [],
};

test('router follows the AI action instead of reclassifying message text', () => {
  const result = validateProposal(
    {
      action: 'none',
      message: 'Book Loft for Alex from 2027-04-12 to 2027-04-13, 100$, leave 10am',
      reservation: null,
      property: null,
      data: '',
    },
    records,
    stay,
  );
  assert.equal(result.action, 'none');
  assert.equal(
    result.message,
    'Book Loft for Alex from 2027-04-12 to 2027-04-13, 100$, leave 10am',
  );
});

test('a reservation action returns the next missing question from the structured draft', () => {
  const result = validateProposal(
    {
      action: 'reservation',
      message: 'What is the total booking price in USD?',
      reservation: stay,
      property: null,
      data: '',
    },
    records,
    stay,
  );
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'What is the total booking price in USD?');
  assert.ok('bookingDraft' in result && result.bookingDraft);
  assert.equal(result.bookingDraft.priceCents, null);
  assert.equal(result.bookingDraft.propertyId, 'studio');
});

test('an availability action returns choices from the structured reservation draft', () => {
  const result = validateProposal(
    {
      action: 'availability',
      message: 'Checking availability.',
      reservation: { ...stay, propertyId: null, guest: 'Lulu' },
      property: null,
      data: '',
    },
    records,
  );
  assert.equal(result.action, 'none');
  assert.equal(result.message, 'Which apartment is this stay for?');
  assert.ok('choices' in result);
  assert.deepEqual(result.choices, {
    field: 'propertyId',
    options: [
      { label: 'Studio', value: 'studio' },
      { label: 'Loft', value: 'loft' },
    ],
  });
});

test('abandon clears only an existing pending booking draft', () => {
  const answer = {
    action: 'abandon' as const,
    message: 'AI message',
    reservation: null,
    property: null,
    data: '',
  };
  const withDraft = validateProposal(answer, records, stay);
  assert.equal(withDraft.action, 'abandon');
  assert.equal(withDraft.message, 'Booking draft abandoned.');
  const withoutDraft = validateProposal(answer, records, null);
  assert.equal(withoutDraft.action, 'none');
  assert.equal(withoutDraft.message, 'There is no booking draft to abandon.');
});

test('an invalid non-booking proposal is rejected without saving', () => {
  const result = validateProposal(
    {
      action: 'payment',
      message: 'Recording payment.',
      reservation: null,
      property: null,
      data: JSON.stringify({ bookingId: 'b1' }),
    },
    records,
  );
  assert.equal(result.action, 'none');
  assert.equal(
    result.message,
    'I could not prepare a complete change. Please check the details and ask again.',
  );
});
