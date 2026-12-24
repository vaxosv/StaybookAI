import { z } from 'zod';
import type { reservationDraft } from './reservation-proposal';
import { bookingConversation } from './booking-conversation';

type Turn = { role: 'user' | 'assistant'; text: string };
type Draft = z.infer<typeof reservationDraft>;

const inquiry =
  /\b(?:do (?:we|you) (?:have|ahve) (?:any )?(?:apartments?|rooms?|places?)|(?:apartments?|rooms?|places?) (?:are |is )?(?:available|free)|(?:available|free) (?:apartments?|rooms?|places?)|which apartment|apartment options)\b/i;
const followUp =
  /\b(?:give me options|show (?:me )?(?:the )?options|one of them|which ones?|what are my options)\b/i;

export function optionContext(message: string, history: Turn[]) {
  if (!followUp.test(message)) return inquiry.test(message) ? message : null;
  for (const turn of [...history].reverse()) {
    if (turn.role !== 'user' || followUp.test(turn.text)) continue;
    return inquiry.test(turn.text) || /\b(?:stay|book|apartments?|availability)\b/i.test(turn.text)
      ? turn.text
      : null;
  }
  return null;
}

export function apartmentOptions(
  draft: Draft | null,
  records: Parameters<typeof bookingConversation>[1],
  text: string,
  today: string,
  pendingDraft: Draft | null = null,
) {
  const guest = text.match(/^([\p{L}’' -]{1,60})\s+(?:wants to|will stay|needs a)\b/iu)?.[1];
  const date = new Date(today + 'T00:00:00Z');
  const offset = /\bafter tomorrow\b/i.test(text)
    ? 2
    : /\btomorrow\b/i.test(text)
      ? 1
      : /\b(today|tonight)\b/i.test(text)
        ? 0
        : null;
  if (offset !== null) date.setUTCDate(date.getUTCDate() + offset);
  const validDate = (value?: string) => z.iso.date().safeParse(value).data;
  const checkIn =
    validDate(draft?.checkIn) ||
    validDate(pendingDraft?.checkIn) ||
    validDate(text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]) ||
    (offset !== null && !/\b(?:leave|until|checkout|check out) tomorrow\b/i.test(text)
      ? date.toISOString().slice(0, 10)
      : '');
  const fields: Draft = {
    existingBookingId: draft?.existingBookingId ?? pendingDraft?.existingBookingId ?? null,
    propertyId: null,
    guest: draft?.guest.trim() || pendingDraft?.guest || guest || '',
    contact: draft?.contact.trim() ? draft.contact : (pendingDraft?.contact ?? ''),
    checkIn,
    checkOut: validDate(draft?.checkOut) || validDate(pendingDraft?.checkOut) || '',
    checkoutTime: draft?.checkoutTime.trim() || pendingDraft?.checkoutTime || '',
    priceCents: draft?.priceCents ?? pendingDraft?.priceCents ?? null,
    paymentStatus:
      pendingDraft && (!draft || draft.paymentStatus === 'unpaid') && !/\bunpaid\b/i.test(text)
        ? pendingDraft.paymentStatus
        : (draft?.paymentStatus ?? pendingDraft?.paymentStatus ?? 'unpaid'),
    notes: draft?.notes.trim() ? draft.notes : (pendingDraft?.notes ?? ''),
  };
  return bookingConversation(fields, records, text, today, true, pendingDraft);
}
