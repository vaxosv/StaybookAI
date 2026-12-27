import { z } from 'zod';
import type { PostgresBookingStore } from '../../booking/postgres-booking.store';
import {
  cancelInput,
  expenseEditInput,
  expenseInput,
  paymentInput,
  propertyEditInput,
  propertyInput,
} from '../../booking/booking.schemas';
import { apartmentOptions } from './apartment-options';
import { answer } from './assistant-response.schema';
import { bookingConversation, friendlyMessage } from './booking-conversation';
import { reservationDraft } from './reservation-proposal';

// The model owns message understanding and returns an action plus structured
// draft. This router applies state rules and validates proposals before review.
export function validateProposal(
  { reservation, ...result }: z.infer<typeof answer>,
  records: Awaited<ReturnType<PostgresBookingStore['list']>>,
  pendingDraft: z.infer<typeof reservationDraft> | null = null,
) {
  if (result.action === 'abandon') {
    if (!pendingDraft)
      return { action: 'none' as const, message: 'There is no booking draft to abandon.', data: '' };
    return { action: 'abandon' as const, message: 'Booking draft abandoned.', reservation: null, data: '' };
  }
  if (result.action === 'availability')
    return apartmentOptions(reservation, records, pendingDraft);
  if (result.action === 'reservation' || (result.action === 'none' && reservation))
    return bookingConversation(reservation, records, pendingDraft);
  result.message = friendlyMessage(result.message, records);
  if (result.action === 'none') return { ...result, data: '' };
  const schemas = {
    property: propertyInput,
    'property-edit': propertyEditInput,
    cancel: cancelInput,
    expense: expenseInput,
    'expense-edit': expenseEditInput,
    payment: paymentInput,
  };
  try {
    const parsed = schemas[result.action].safeParse(JSON.parse(result.data));
    if (parsed.success) return { ...result, data: JSON.stringify(parsed.data) };
  } catch { /* Ask for a new proposal below. */ }
  return { message: 'I could not prepare a complete change. Please check the details and ask again.', action: 'none', data: '' };
}
