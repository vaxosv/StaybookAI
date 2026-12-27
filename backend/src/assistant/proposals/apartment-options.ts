import type { z } from 'zod';
import type { reservationDraft } from './reservation-proposal';
import { bookingConversation } from './booking-conversation';

type Draft = z.infer<typeof reservationDraft>;

export function apartmentOptions(
  draft: Draft | null,
  records: Parameters<typeof bookingConversation>[1],
  pendingDraft: Draft | null = null,
) {
  return bookingConversation(draft, records, pendingDraft, true);
}
