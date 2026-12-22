import { z } from 'zod';
import { bookingInput } from './booking-input';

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

interface Context {
  properties: { id: string; name: string }[];
  bookings: { id: string; canceled: number }[];
}

function clarify(message: string) {
  return { action: 'none' as const, message, data: '' };
}

export function prepareReservation(draft: z.infer<typeof reservationDraft> | null, context: Context) {
  const { properties, bookings } = context;
  if (!properties.length) return clarify('Please add an apartment before creating a booking.');
  if (!draft) return clarify('Which apartment, guest, dates and total price should I use?');
  const { existingBookingId: id, checkoutTime, ...fields } = draft;
  if (id !== null && !bookings.some((b) => b.id === id && !b.canceled))
    return clarify('Which existing booking should I update? Please give the guest and check-in date.');

  const propertyId =
    fields.propertyId ?? (properties.length === 1 && id === null ? properties[0].id : null);
  if (!properties.some((p) => p.id === propertyId))
    return clarify('Which apartment is this stay for? ' + properties.map((p) => p.name).join(', '));

  const time = checkoutTime.trim();
  const notes =
    time && !fields.notes.includes(time)
      ? [fields.notes, 'Checkout: ' + time].filter(Boolean).join('\n')
      : fields.notes;
  const parsed = bookingInput.safeParse({ ...fields, propertyId, notes });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === 'guest') return clarify('What name should I put on the booking?');
    if (field === 'priceCents') return clarify('What is the total booking price in USD?');
    if (field === 'contact' || field === 'notes')
      return clarify('Could you shorten the contact details or notes to 500 characters each?');
    return clarify('What are the check-in and checkout dates? Checkout must be after check-in.');
  }
  return {
    action: 'reservation' as const,
    message:
      id === null ? 'Review this booking before saving it.' : 'Review these changes before saving them.',
    data: JSON.stringify({ ...(id === null ? {} : { id }), data: parsed.data }),
  };
}
