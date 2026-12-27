import { z } from 'zod';
import { bookingInput } from '../../booking/booking.schemas';

// Keep the model contract simple. The same domain checks as manual entry run below.
export const reservationDraft = z.object({
  existingBookingId: z.string().nullable(),
  propertyId: z.string().nullable(),
  guest: z.string(),
  contact: z.string(),
  checkIn: z.string(),
  checkOut: z.string(),
  checkoutTime: z.string(),
  priceCents: z.number().int().nullable(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']),
  notes: z.string(),
});

export type ReservationDraft = z.infer<typeof reservationDraft>;
export type BookingChoices = {
  field: 'propertyId';
  options: { label: string; value: string }[];
};

interface Context {
  properties: { id: string; name: string; address?: string; notes?: string }[];
  archivedProperties?: { id: string; name: string; address?: string; notes?: string }[];
  bookings: {
    id: string;
    canceled: number;
    propertyId?: string;
    checkIn?: string;
    checkOut?: string;
  }[];
}

function clarify(message: string, choices?: BookingChoices) {
  return {
    action: 'none' as const,
    message,
    data: '',
    ...(choices ? { choices } : {}),
  };
}

function allowedProperties(fields: ReservationDraft, context: Context) {
  if (!fields.existingBookingId) return context.properties;
  const booking = context.bookings.find(
    (item) => item.id === fields.existingBookingId && !item.canceled,
  );
  if (!booking?.propertyId) return context.properties;
  if (context.properties.some((property) => property.id === booking.propertyId))
    return context.properties;
  const archived = (context.archivedProperties ?? []).find(
    (property) => property.id === booking.propertyId,
  );
  return archived ? [...context.properties, archived] : context.properties;
}

function isArchivedProperty(
  property: Context['properties'][number],
  context: Context,
) {
  return !context.properties.some((item) => item.id === property.id);
}

function availableProperties(fields: ReservationDraft, context: Context) {
  const { checkIn, checkOut } = fields;
  const properties = allowedProperties(fields, context);
  if (!checkIn) return properties;
  const datesValid = Boolean(checkOut && checkOut > checkIn);
  return properties.filter(
    (property) =>
      !context.bookings.some(
        (booking) =>
          !booking.canceled &&
          booking.id !== fields.existingBookingId &&
          booking.propertyId === property.id &&
          typeof booking.checkIn === 'string' &&
          typeof booking.checkOut === 'string' &&
          booking.checkOut > checkIn &&
          (datesValid ? booking.checkIn < checkOut : booking.checkIn <= checkIn),
      ),
  );
}

function apartmentChoices(
  fields: ReservationDraft,
  context: Context,
): BookingChoices | undefined {
  const options = availableProperties(fields, context).map((property) => ({
    label: isArchivedProperty(property, context)
      ? `${property.name} (removed)`
      : property.name,
    value: property.id,
  }));
  return options.length ? { field: 'propertyId', options } : undefined;
}

function progressFor(
  draft: ReservationDraft,
  context: Context,
  autoSelectSingle: boolean,
):
  | { ready: true; response: { action: 'reservation'; message: string; data: string } }
  | { ready: false; message: string; choices?: BookingChoices } {
  const { bookings } = context;
  const properties = allowedProperties(draft, context);
  if (!properties.length)
    return { ready: false, message: 'Please add an apartment before creating a booking.' };
  const id = draft.existingBookingId;
  if (id !== null && !bookings.some((booking) => booking.id === id && !booking.canceled))
    return {
      ready: false,
      message: 'Which existing booking should I update? Please give the guest and check-in date.',
    };
  if (!draft.guest.trim() && autoSelectSingle)
    return { ready: false, message: 'What name should I put on the booking?' };

  const requestedId = draft.propertyId || null;
  const propertyId =
    requestedId ??
    (autoSelectSingle && id === null && properties.length === 1 ? properties[0].id : null);
  const property = propertyId ? properties.find((item) => item.id === propertyId) : undefined;
  if (!property) {
    const choices = apartmentChoices(draft, context);
    if (!choices)
      return {
        ready: false,
        message: 'No apartments are available for those dates. What other dates should I use?',
      };
    return { ready: false, message: 'Which apartment is this stay for?', choices };
  }
  if (!draft.guest.trim())
    return { ready: false, message: 'What name should I put on the booking?' };

  if (!z.iso.date().safeParse(draft.checkIn).success)
    return { ready: false, message: 'What date is check-in?' };
  if (!z.iso.date().safeParse(draft.checkOut).success)
    return { ready: false, message: 'What date is check-out?' };
  if (draft.checkOut <= draft.checkIn)
    return { ready: false, message: 'Checkout must be after check-in. What date is check-out?' };

  const available = availableProperties(draft, context);
  if (!available.some((item) => item.id === property.id)) {
    const choices = apartmentChoices(draft, context);
    if (!choices)
      return {
        ready: false,
        message: 'That apartment is already booked for those dates. What other dates should I use?',
      };
    return {
      ready: false,
      message: 'That apartment is already booked for those dates. Which apartment should I use?',
      choices,
    };
  }

  if (
    draft.priceCents === null ||
    !Number.isInteger(draft.priceCents) ||
    draft.priceCents < 0 ||
    draft.priceCents > 10000000000
  )
    return { ready: false, message: 'What is the total booking price in USD?' };

  const parsed = bookingInput.safeParse({ ...draft, propertyId: property.id });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === 'guest') return { ready: false, message: 'What name should I put on the booking?' };
    if (field === 'priceCents')
      return { ready: false, message: 'What is the total booking price in USD?' };
    if (field === 'contact' || field === 'notes')
      return {
        ready: false,
        message: 'Could you shorten the contact details or notes to 500 characters each?',
      };
    if (field === 'checkIn' || field === 'checkOut')
      return { ready: false, message: 'Checkout must be after check-in. What date is check-out?' };
    return {
      ready: false,
      message: 'What are the check-in and checkout dates? Checkout must be after check-in.',
    };
  }
  return {
    ready: true,
    response: {
      action: 'reservation',
      message:
        id === null
          ? 'Review this booking before saving it.'
          : 'Review these changes before saving them.',
      data: JSON.stringify({ ...(id === null ? {} : { id }), data: parsed.data }),
    },
  };
}

export function reservationProgress(
  draft: ReservationDraft,
  context: Context,
  autoSelectSingle = true,
) {
  return { fields: draft, progress: progressFor(draft, context, autoSelectSingle) };
}

export function prepareReservation(draft: ReservationDraft | null, context: Context) {
  if (!draft) return clarify('Which apartment, guest, dates and total price should I use?');
  const { progress } = reservationProgress(draft, context, true);
  return progress.ready
    ? progress.response
    : clarify(progress.message, progress.choices);
}

export function reservationQuestionDraft(
  draft: ReservationDraft,
  context: Context,
  autoSelectSingle: boolean,
) {
  const fields = draft;
  const properties = allowedProperties(fields, context);
  const propertyId =
    fields.propertyId && properties.some((property) => property.id === fields.propertyId)
      ? fields.propertyId
      : autoSelectSingle &&
          fields.existingBookingId === null &&
          properties.length === 1
        ? properties[0].id
        : '';
  return {
    existingBookingId: fields.existingBookingId,
    propertyId,
    guest: fields.guest,
    contact: fields.contact,
    checkIn: fields.checkIn,
    checkOut: fields.checkOut,
    checkoutTime: fields.checkoutTime,
    priceCents: fields.priceCents,
    paymentStatus: fields.paymentStatus,
    notes: fields.notes,
  };
}

export type { Context as ReservationContext };
