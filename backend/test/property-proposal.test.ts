import test from 'node:test';
import assert from 'node:assert/strict';
import { firstValueFrom, of } from 'rxjs';
import { AssistantService } from '../src/assistant/assistant.service';
import { assistantRequest } from '../src/assistant/assistant.schemas';
import { bookingAssistantPrompt } from '../src/assistant/proposals/assistant-prompt';
import { propertyDraft } from '../src/assistant/proposals/property-proposal';
import { prepareReservation, reservationDraft } from '../src/assistant/proposals/reservation-proposal';
import { validateProposal } from '../src/assistant/proposals/validate-proposal';
import { propertySelection } from '../src/assistant/proposals/property-proposal';

const garden = { id: 'garden', name: 'Garden', address: '1 Main St', notes: 'Quiet' };
const loft = { id: 'loft', name: 'Loft', address: '', notes: '' };
const old = { id: 'old', name: 'Old House', address: '2 Old Rd', notes: '' };
const records = {
  properties: [garden, loft],
  archivedProperties: [old],
  bookings: [{ id: 'b1', propertyId: 'garden', canceled: 0 }],
  payments: [],
  expenses: [],
};
const baseAnswer = {
  message: 'AI text',
  action: 'none' as const,
  reservation: null,
  property: null,
  data: '',
};
const editDraft = propertyDraft.parse({
  operation: 'edit',
  existingPropertyId: null,
  name: 'Sunset',
  address: '',
  notes: '',
});

type PropertyResult = {
  action: string;
  message: string;
  data: string;
  choices?: { field: 'propertyId'; options: { label: string; value: string }[] };
  propertyDraft?: ReturnType<typeof propertyDraft.parse>;
};
const resultOf = (value: unknown) => value as PropertyResult;

test('apartment create asks for a missing name and then proposes the validated fields', () => {
  const missing = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property',
        property: { existingPropertyId: null, name: '   ', address: '5 Bay', notes: '' },
      },
      records,
    ),
  );
  assert.equal(missing.action, 'none');
  assert.equal(missing.message, 'What should I name the apartment?');
  assert.deepEqual(missing.propertyDraft, {
    operation: 'create',
    existingPropertyId: null,
    name: '',
    address: '5 Bay',
    notes: '',
  });

  const ready = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property',
        property: { existingPropertyId: null, name: ' Sea View ', address: '5 Bay', notes: '' },
      },
      records,
    ),
  );
  assert.equal(ready.action, 'property');
  assert.equal(ready.message, 'Review this apartment before adding it.');
  assert.deepEqual(JSON.parse(ready.data), {
    name: 'Sea View',
    address: '5 Bay',
    notes: '',
  });
  assert.equal(ready.propertyDraft?.operation, 'create');

  const tooLong = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property',
        property: { existingPropertyId: null, name: 'A'.repeat(501), address: '', notes: '' },
      },
      records,
    ),
  );
  assert.equal(tooLong.action, 'none');
  assert.equal(tooLong.message, 'Could you shorten the apartment details to 500 characters?');
});

test('apartment edit resolves active targets, preserves existing fields, and offers active choices only', () => {
  const choices = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: { existingPropertyId: null, name: 'Sunset', address: '', notes: '' },
      },
      records,
    ),
  );
  assert.equal(choices.action, 'none');
  assert.equal(choices.message, 'Which apartment should I edit?');
  assert.deepEqual(choices.choices, {
    field: 'propertyId',
    options: [
      { label: 'Garden', value: 'garden' },
      { label: 'Loft', value: 'loft' },
    ],
  });
  assert.equal(choices.propertyDraft?.name, 'Sunset');

  const ready = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: {
          existingPropertyId: 'garden',
          name: 'Rose',
          address: '1 Main St',
          notes: 'Quiet',
        },
      },
      records,
    ),
  );
  assert.equal(ready.action, 'property-edit');
  assert.equal(ready.message, 'Review these apartment changes before saving them.');
  assert.deepEqual(JSON.parse(ready.data), {
    id: 'garden',
    data: { name: 'Rose', address: '1 Main St', notes: 'Quiet' },
  });
  assert.equal(ready.propertyDraft?.existingPropertyId, 'garden');

  const unchanged = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: {
          existingPropertyId: 'garden',
          name: 'Garden',
          address: '1 Main St',
          notes: 'Quiet',
        },
      },
      records,
    ),
  );
  assert.equal(unchanged.action, 'none');
  assert.equal(unchanged.message, 'What should I change about Garden?');

  const archivedTarget = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: { existingPropertyId: 'old', name: 'Old House', address: '', notes: '' },
      },
      records,
    ),
  );
  assert.equal(archivedTarget.action, 'none');
  assert.equal(archivedTarget.message, 'Which apartment should I edit?');
  assert.deepEqual(
    archivedTarget.choices?.options.map((option) => option.value),
    ['garden', 'loft'],
  );
});

test('apartment archive warns about non-canceled bookings and keeps choices active-only', () => {
  const withBooking = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: { existingPropertyId: 'garden', name: '', address: '', notes: '' } },
      records,
    ),
  );
  assert.equal(withBooking.action, 'property-archive');
  assert.equal(
    withBooking.message,
    'Removing Garden archives it. 1 non-canceled booking will keep this apartment name.',
  );
  assert.deepEqual(JSON.parse(withBooking.data), { id: 'garden' });
  assert.equal(withBooking.propertyDraft?.operation, 'archive');

  const noBookings = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: { existingPropertyId: 'loft', name: '', address: '', notes: '' } },
      records,
    ),
  );
  assert.equal(noBookings.message, 'Review before removing Loft.');

  const multiple = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: null },
      records,
    ),
  );
  assert.equal(multiple.action, 'none');
  assert.equal(multiple.message, 'Which apartment should I remove?');
  assert.deepEqual(multiple.choices?.options.map((option) => option.label), ['Garden', 'Loft']);

  const single = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: null },
      { ...records, properties: [loft] },
    ),
  );
  assert.equal(single.action, 'property-archive');
  assert.deepEqual(JSON.parse(single.data), { id: 'loft' });

  const noApartments = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: null },
      { ...records, properties: [] },
    ),
  );
  assert.equal(noApartments.action, 'none');
  assert.equal(noApartments.message, 'There are no apartments to remove.');
});

test('local apartment selection resolves edit and archive proposals without the model', () => {
  const editChoice = resultOf(
    propertySelection(editDraft, { field: 'propertyId', value: 'garden' }, records),
  );
  assert.equal(editChoice.action, 'property-edit');
  assert.deepEqual(JSON.parse(editChoice.data), {
    id: 'garden',
    data: { name: 'Sunset', address: '1 Main St', notes: 'Quiet' },
  });

  const noChangeDraft = { ...editDraft, name: '' };
  const noChange = resultOf(
    propertySelection(noChangeDraft, { field: 'propertyId', value: 'garden' }, records),
  );
  assert.equal(noChange.action, 'none');
  assert.equal(noChange.message, 'What should I change about Garden?');
  assert.equal(noChange.propertyDraft?.name, 'Garden');

  const archiveDraft = propertyDraft.parse({
    operation: 'archive',
    existingPropertyId: null,
    name: '',
    address: '',
    notes: '',
  });
  const archiveChoice = resultOf(
    propertySelection(archiveDraft, { field: 'propertyId', value: 'garden' }, records),
  );
  assert.equal(archiveChoice.action, 'property-archive');
  assert.deepEqual(JSON.parse(archiveChoice.data), { id: 'garden' });
  assert.match(archiveChoice.message, /1 non-canceled booking/);

  const stale = resultOf(
    propertySelection(editDraft, { field: 'propertyId', value: 'old' }, records),
  );
  assert.equal(stale.action, 'none');
  assert.equal(stale.message, 'That apartment is no longer available. Which apartment should I edit?');
  assert.deepEqual(stale.choices?.options.map((option) => option.value), ['garden', 'loft']);
});

test('stale or archived targets never copy their fields onto active apartments', () => {
  const single = { ...records, properties: [loft] };
  const invalidModel = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: {
          existingPropertyId: 'old',
          name: 'Old House',
          address: '2 Old Rd',
          notes: '',
        },
      },
      single,
    ),
  );
  assert.equal(invalidModel.action, 'none');
  assert.equal(invalidModel.message, 'Which apartment should I edit?');
  assert.deepEqual(invalidModel.propertyDraft, {
    operation: 'edit',
    existingPropertyId: null,
    name: '',
    address: '',
    notes: '',
  });
  assert.deepEqual(invalidModel.choices?.options.map((option) => option.value), ['loft']);
  const afterChoice = resultOf(
    propertySelection(invalidModel.propertyDraft!, { field: 'propertyId', value: 'loft' }, single),
  );
  assert.equal(afterChoice.action, 'none');
  assert.equal(afterChoice.message, 'What should I change about Loft?');

  const multiple = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-edit',
        property: {
          existingPropertyId: 'old',
          name: 'Old House',
          address: '2 Old Rd',
          notes: '',
        },
      },
      records,
    ),
  );
  assert.equal(multiple.action, 'none');
  assert.equal(multiple.propertyDraft?.name, '');
  assert.equal(multiple.propertyDraft?.address, '');
  const multipleChoice = resultOf(
    propertySelection(multiple.propertyDraft!, { field: 'propertyId', value: 'garden' }, records),
  );
  assert.equal(multipleChoice.action, 'none');
  assert.equal(multipleChoice.message, 'What should I change about Garden?');

  const staleDraft = propertyDraft.parse({
    operation: 'edit',
    existingPropertyId: 'old',
    name: 'Old House',
    address: '2 Old Rd',
    notes: '',
  });
  const staleChoice = resultOf(
    propertySelection(staleDraft, { field: 'propertyId', value: 'garden' }, records),
  );
  assert.equal(staleChoice.action, 'none');
  assert.equal(staleChoice.message, 'What should I change about Garden?');
});

test('stale archive targets do not auto-remove the only active apartment', () => {
  const single = { ...records, properties: [loft] };
  const invalidModel = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'property-archive',
        property: {
          existingPropertyId: 'old',
          name: 'Old House',
          address: '2 Old Rd',
          notes: '',
        },
      },
      single,
    ),
  );
  assert.equal(invalidModel.action, 'none');
  assert.equal(invalidModel.message, 'Which apartment should I remove?');
  assert.deepEqual(invalidModel.choices?.options.map((option) => option.value), ['loft']);

  const staleDraft = propertyDraft.parse({
    operation: 'archive',
    existingPropertyId: 'old',
    name: 'Old House',
    address: '2 Old Rd',
    notes: '',
  });
  const pending = resultOf(
    validateProposal(
      { ...baseAnswer, action: 'property-archive', property: null },
      single,
      null,
      staleDraft,
    ),
  );
  assert.equal(pending.action, 'none');
  assert.equal(pending.message, 'Which apartment should I remove?');
  assert.deepEqual(pending.choices?.options.map((option) => option.value), ['loft']);
});

test('apartment abandon clears a pending property draft while preserving booking-draft behavior', () => {
  const propertyOnly = resultOf(
    validateProposal({ ...baseAnswer, action: 'abandon' }, records, null, editDraft),
  );
  assert.equal(propertyOnly.action, 'abandon');
  assert.equal(propertyOnly.message, 'Apartment change abandoned.');

  const none = resultOf(validateProposal({ ...baseAnswer, action: 'abandon' }, records));
  assert.equal(none.action, 'none');
  assert.equal(none.message, 'There is no booking draft to abandon.');

  const booking = validateProposal({ ...baseAnswer, action: 'abandon' }, records, {
    ...reservationDraft.parse({
      existingBookingId: null,
      propertyId: 'garden',
      guest: 'Alex',
      contact: '',
      checkIn: '2027-01-01',
      checkOut: '2027-01-02',
      checkoutTime: '',
      priceCents: 1000,
      paymentStatus: 'unpaid',
      notes: '',
    }),
  }, editDraft);
  assert.equal(booking.action, 'abandon');
  assert.equal(booking.message, 'Booking draft abandoned.');
});

test('the assistant request contract accepts property drafts and the prompt covers apartment and onboarding rules', () => {
  const parsed = assistantRequest.parse({
    message: 'Garden',
    propertyDraft: {
      operation: 'create',
      existingPropertyId: null,
      name: '',
      address: '',
      notes: '',
    },
  });
  assert.equal(parsed.propertyDraft?.operation, 'create');
  const alsoPrompted = resultOf(
    validateProposal(
      {
        ...baseAnswer,
        action: 'none',
        property: { existingPropertyId: null, name: 'Garden', address: '12 Main St', notes: '' },
      },
      { ...records, properties: [], archivedProperties: [], bookings: [] },
    ),
  );
  assert.equal(alsoPrompted.action, 'property');
  assert.deepEqual(JSON.parse(alsoPrompted.data), {
    name: 'Garden',
    address: '12 Main St',
    notes: '',
  });

  for (const phrase of [
    'property-archive',
    'pendingPropertyDraft',
    'archivedProperties',
    'no active or archived apartments',
    'complete updated name, address and notes',
    'Extract every apartment fact',
    'If an apartment target is missing or ambiguous',
    'action property-edit',
  ]) {
    assert.ok(bookingAssistantPrompt.includes(phrase), `expected prompt to mention ${phrase}`);
  }
});

test('editing an existing booking may keep its current archived apartment but new bookings cannot choose it', () => {
  const base = reservationDraft.parse({
    existingBookingId: 'prior',
    propertyId: 'old',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    checkoutTime: '',
    priceCents: 20000,
    paymentStatus: 'unpaid',
    notes: '',
  });
  const context = {
    properties: [loft],
    archivedProperties: [old],
    bookings: [{ id: 'prior', propertyId: 'old', canceled: 0 }],
  };
  const kept = prepareReservation(base, context);
  assert.equal(kept.action, 'reservation');
  assert.equal(JSON.parse(kept.data).data.propertyId, 'old');

  const choices = prepareReservation({ ...base, propertyId: null }, context);
  assert.equal(choices.action, 'none');
  assert.equal(choices.message, 'Which apartment is this stay for?');
  assert.deepEqual(choices.choices, {
    field: 'propertyId',
    options: [
      { label: 'Loft', value: 'loft' },
      { label: 'Old House (removed)', value: 'old' },
    ],
  });

  const newBooking = prepareReservation({ ...base, existingBookingId: null }, context);
  assert.equal(newBooking.action, 'none');
  assert.deepEqual(newBooking.choices?.options.map((option) => option.value), ['loft']);
});

test('assistant service resolves archive choices locally without calling the model', async () => {
  let modelCalls = 0;
  const access = {
    run$: (_request: unknown, execute: (model: unknown) => unknown) =>
      execute({
        request$: () => {
          modelCalls += 1;
          return of({});
        },
      }),
  };
  const store = { list: async () => records };
  const service = new AssistantService(
    access as never,
    {} as never,
    store as never,
    {} as never,
  );
  const result = resultOf(
    await firstValueFrom(
      service.ask(
        { user: { id: 'alice' } } as never,
        {
          message: 'Garden',
          history: [],
          today: '2026-12-27',
          propertyDraft: propertyDraft.parse({
            operation: 'archive',
            existingPropertyId: null,
            name: '',
            address: '',
            notes: '',
          }),
          selection: { field: 'propertyId', value: 'garden' },
        },
        '9f3ea155-42e7-4c7b-bab4-54888b53b42d',
        new AbortController().signal,
      ),
    ),
  );
  assert.equal(modelCalls, 0);
  assert.equal(result.action, 'property-archive');
});

test('assistant service resolves apartment choices locally without calling the model', async () => {
  let modelCalls = 0;
  const access = {
    run$: (_request: unknown, execute: (model: unknown) => unknown) =>
      execute({
        request$: () => {
          modelCalls += 1;
          return of({});
        },
      }),
  };
  const store = { list: async () => records };
  const service = new AssistantService(
    access as never,
    {} as never,
    store as never,
    {} as never,
  );
  const result = resultOf(
    await firstValueFrom(
      service.ask(
        { user: { id: 'alice' } } as never,
        {
          message: 'Garden',
          history: [],
          today: '2026-12-27',
          propertyDraft: editDraft,
          selection: { field: 'propertyId', value: 'garden' },
        },
        '9f3ea155-42e7-4c7b-bab4-54888b53b42d',
        new AbortController().signal,
      ),
    ),
  );
  assert.equal(modelCalls, 0);
  assert.equal(result.action, 'property-edit');
});
