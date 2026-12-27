import type { z } from 'zod';
import {
  reservationProgress,
  reservationQuestionDraft,
  type reservationDraft,
} from './reservation-proposal';

type Draft = z.infer<typeof reservationDraft>;
type Context = Parameters<typeof reservationProgress>[1];

const uuid = /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi;

export function friendlyMessage(message: string, context: Context) {
  const properties = [...context.properties, ...(context.archivedProperties ?? [])];
  return message
    .replace(uuid, (id) => properties.find((p) => p.id === id)?.name ?? 'the selected record')
    .replace(/\b(?:property|apartment|booking|reservation)\s+IDs?\b/gi, 'name');
}

// Merge the AI's structured reservation draft with the pending draft. Text
// understanding belongs to the model; this function only applies field rules.
export function bookingConversation(
  draft: Draft | null,
  context: Context,
  pendingDraft: Draft | null = null,
  showOptions = false,
) {
  const fields: Draft = {
    existingBookingId: draft?.existingBookingId ?? pendingDraft?.existingBookingId ?? null,
    propertyId: showOptions
      ? null
      : (draft?.propertyId ?? pendingDraft?.propertyId ?? null),
    guest: draft?.guest.trim() || pendingDraft?.guest.trim() || '',
    contact: draft?.contact.trim() ? draft.contact : (pendingDraft?.contact ?? ''),
    checkIn: draft?.checkIn || pendingDraft?.checkIn || '',
    checkOut: draft?.checkOut || pendingDraft?.checkOut || '',
    checkoutTime: draft?.checkoutTime.trim() || pendingDraft?.checkoutTime || '',
    priceCents: draft?.priceCents ?? pendingDraft?.priceCents ?? null,
    paymentStatus: draft?.paymentStatus ?? pendingDraft?.paymentStatus ?? 'unpaid',
    notes: draft?.notes.trim() ? draft.notes : (pendingDraft?.notes ?? ''),
  };
  const autoSelectSingle = !showOptions;
  const { fields: normalized, progress } = reservationProgress(fields, context, autoSelectSingle);
  if (progress.ready) return progress.response;
  return {
    action: 'none' as const,
    data: '',
    message: progress.message,
    ...(progress.choices ? { choices: progress.choices } : {}),
    bookingDraft: reservationQuestionDraft(normalized, context, autoSelectSingle),
  };
}

export function bookingSelection(
  draft: Draft | null,
  selection: { field: 'propertyId'; value: string },
  context: Context,
) {
  const base: Draft = draft ?? {
    existingBookingId: null,
    propertyId: null,
    guest: '',
    contact: '',
    checkIn: '',
    checkOut: '',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: '',
  };
  const next = { ...base, propertyId: selection.value };
  return bookingConversation(next, context, draft, false);
}
