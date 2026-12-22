import type { z } from 'zod';
import { prepareReservation, type reservationDraft } from './reservation-proposal';

type Draft = z.infer<typeof reservationDraft>;
type Context = Parameters<typeof prepareReservation>[1];

const uuid = /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi;

export function friendlyMessage(message: string, context: Context) {
  return message
    .replace(uuid, (id) => context.properties.find((p) => p.id === id)?.name ?? 'the selected record')
    .replace(/\b(?:property|apartment|booking|reservation)\s+IDs?\b/gi, 'name');
}

// Preserve a single explicit full payment when the model leaves out the price.
// Deposits, split payments and multiple amounts need an explicit total.
function paidAmount(text: string) {
  if (/\b(deposit|partial(?:ly)?|balance|per night|refund|remaining|not|hasn['’]t)\b/i.test(text))
    return null;
  if (/\d,\d|\d\.\d{3}/.test(text)) return null;
  const amounts = [...text.matchAll(/(?:\$\s*\d+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?\s*(?:\$|USD\b))/gi)];
  if (
    amounts.length !== 1 ||
    !/\b(?:paid|payed|payment is done|pay is done)\s*$/i.test(text.slice(0, amounts[0].index))
  )
    return null;
  const cents = Math.round(Number(amounts[0][0].replace(/[^\d.]/g, '')) * 100);
  return cents <= 10000000000 ? cents : null;
}

export function bookingConversation(
  draft: Draft | null,
  context: Context,
  text: string,
  today: string,
  showOptions = false,
) {
  if (draft?.existingBookingId != null || !context.properties.length)
    return prepareReservation(draft, context);

  const paid = draft?.paymentStatus === 'partial' ? null : paidAmount(text);
  const total = draft?.priceCents ? draft.priceCents : (paid ?? draft?.priceCents ?? null);
  const guest = text.match(/^([\p{L}’' -]{1,60})\s+will stay\b/iu)?.[1];
  const tomorrow = new Date(today + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const fields = {
    guest: draft?.guest.trim() || guest || '',
    checkIn: draft?.checkIn || (/\b(?:tonight|today)\b/i.test(text) ? today : ''),
    checkOut:
      draft?.checkOut ||
      (/\b(?:leave|leav|until|check out) tomorrow\b/i.test(text)
        ? tomorrow.toISOString().slice(0, 10)
        : ''),
    priceCents: total,
    paymentStatus:
      paid !== null && total === paid ? ('paid' as const) : (draft?.paymentStatus ?? 'unpaid'),
    notes: draft?.notes ?? '',
    contact: draft?.contact ?? '',
    checkoutTime: draft?.checkoutTime ?? '',
    existingBookingId: null,
    propertyId: draft?.propertyId ?? null,
  };
  const property = context.properties.find((p) => p.id === fields.propertyId);
  const normalize = (s: string) => s.toLowerCase().replaceAll('’', "'").trim();
  const explicit = property && normalize(text).includes(normalize(property.name));
  // Never infer a choice from a shared prefix or a model-generated identifier.
  if (
    context.properties.length > 1 &&
    (!explicit ||
      context.properties.some(
        (p) => p.id !== property?.id && normalize(p.name).startsWith(normalize(property?.name ?? '')),
      ))
  ) {
    fields.propertyId = null;
  }
  if (!showOptions) {
    const result = prepareReservation(fields, context);
    if (result.action === 'reservation') return result;
  }
  const propertyId = showOptions
    ? ''
    : (context.properties.find((p) => p.id === fields.propertyId)?.id ??
      (context.properties.length === 1 ? context.properties[0].id : ''));
  const {
    checkoutTime,
    guest: guestName,
    contact,
    checkIn,
    checkOut,
    priceCents,
    paymentStatus,
  } = fields;
  return {
    action: 'none' as const,
    data: '',
    message: showOptions
      ? 'Select an apartment to start a booking.'
      : propertyId
        ? 'Complete the missing details below.'
        : 'Which apartment is this stay for?',
    bookingDraft: {
      guest: guestName,
      contact,
      checkIn,
      checkOut,
      priceCents,
      paymentStatus,
      propertyId,
      notes:
        checkoutTime && !fields.notes.includes(checkoutTime)
          ? [fields.notes, 'Checkout: ' + checkoutTime].filter(Boolean).join('\n')
          : fields.notes,
    },
  };
}
