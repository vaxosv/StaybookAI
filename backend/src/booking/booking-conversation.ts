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

export function isAbandonRequest(text: string) {
  const message = text.trim().toLowerCase().replace(/[.!?]+$/, '');
  if (!message) return false;
  if (/^(?:never ?mind|forget it|start over)\b/.test(message)) return true;
  if (/^cancel\s+(?:this\s+|the\s+|my\s+)?draft\b/.test(message)) return true;
  if (
    /^(?:abandon|discard)(?:\s+(?:this|the|my|our|new))?\s+(?:booking|reservation|draft|stay)\b/.test(
      message,
    )
  )
    return true;
  return /^(?:abandon|discard)$/.test(message);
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
  pendingDraft: Draft | null = null,
) {
  const { properties } = context;
  const normalize = (s: string) => s.toLowerCase().replaceAll('’', "'").trim();
  const tomorrow = new Date(today + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const modelStatus = draft?.paymentStatus;
  let paymentStatus: Draft['paymentStatus'] =
    pendingDraft && (!draft || modelStatus === 'unpaid') && !/\bunpaid\b/i.test(text)
      ? pendingDraft.paymentStatus
      : (modelStatus ?? pendingDraft?.paymentStatus ?? 'unpaid');

  const guest =
    draft?.guest.trim() ||
    pendingDraft?.guest.trim() ||
    text.match(/^([\p{L}’' -]{1,60})\s+will stay\b/iu)?.[1] ||
    '';
  const contact = draft?.contact.trim() ? draft.contact : (pendingDraft?.contact ?? '');
  const notes = draft?.notes.trim() ? draft.notes : (pendingDraft?.notes ?? '');
  const checkIn =
    draft?.checkIn ||
    pendingDraft?.checkIn ||
    (/\b(?:tonight|today)\b/i.test(text) ? today : '');
  const checkOut =
    draft?.checkOut ||
    pendingDraft?.checkOut ||
    (/\b(?:leave|leav|until|check out) tomorrow\b/i.test(text)
      ? tomorrow.toISOString().slice(0, 10)
      : '');
  const checkoutTime = draft?.checkoutTime.trim() || pendingDraft?.checkoutTime || '';
  const existingBookingId =
    draft?.existingBookingId ?? pendingDraft?.existingBookingId ?? null;

  const paid = paymentStatus === 'partial' ? null : paidAmount(text);
  const priceCents = draft?.priceCents ?? pendingDraft?.priceCents ?? paid ?? null;
  if (paid !== null && priceCents === paid) paymentStatus = 'paid';

  const propertyChangeAllowed = (id: string) => {
    const proposed = properties.find((p) => p.id === id);
    if (!proposed) return null;
    if (properties.length === 1) return proposed.id;
    const name = normalize(proposed.name);
    const named = normalize(text).includes(name);
    const sharedPrefix = properties.some(
      (p) => p.id !== proposed.id && normalize(p.name).startsWith(name),
    );
    return named && !sharedPrefix ? proposed.id : null;
  };

  let propertyId: string | null;
  if (pendingDraft) {
    // Keep the chosen apartment across follow-up edits unless the model proposes a different one.
    const proposedId = draft?.propertyId ?? null;
    propertyId =
      proposedId && proposedId !== pendingDraft.propertyId
        ? propertyChangeAllowed(proposedId)
        : pendingDraft.propertyId;
  } else {
    propertyId = draft?.propertyId ?? null;
    const property = properties.find((p) => p.id === propertyId);
    const name = property ? normalize(property.name) : '';
    const explicit = Boolean(property && normalize(text).includes(name));
    // Never infer a choice from a shared prefix or a model-generated identifier.
    if (
      properties.length > 1 &&
      (!explicit ||
        properties.some(
          (p) => p.id !== property?.id && normalize(p.name).startsWith(name),
        ))
    ) {
      propertyId = null;
    }
  }

  const fields: Draft = {
    existingBookingId,
    propertyId,
    guest,
    contact,
    checkIn,
    checkOut,
    checkoutTime,
    priceCents,
    paymentStatus,
    notes,
  };

  if (!properties.length) return prepareReservation(fields, context);
  const knownExisting =
    existingBookingId === null ||
    context.bookings.some((b) => b.id === existingBookingId && !b.canceled);
  if (!knownExisting) return prepareReservation(fields, context);

  if (!showOptions) {
    const result = prepareReservation(fields, context);
    if (result.action === 'reservation') return result;
  }
  const resolvedPropertyId = showOptions
    ? ''
    : (properties.find((p) => p.id === fields.propertyId)?.id ??
      (properties.length === 1 && existingBookingId === null ? properties[0].id : ''));
  return {
    action: 'none' as const,
    data: '',
    message: showOptions
      ? 'Select an apartment to start a booking.'
      : resolvedPropertyId
        ? 'Complete the missing details below.'
        : 'Which apartment is this stay for?',
    bookingDraft: {
      existingBookingId,
      propertyId: resolvedPropertyId,
      guest: fields.guest,
      contact: fields.contact,
      checkIn: fields.checkIn,
      checkOut: fields.checkOut,
      checkoutTime: fields.checkoutTime,
      priceCents: fields.priceCents,
      paymentStatus: fields.paymentStatus,
      notes:
        checkoutTime && !fields.notes.includes(checkoutTime)
          ? [fields.notes, 'Checkout: ' + checkoutTime].filter(Boolean).join('\n')
          : fields.notes,
    },
  };
}
