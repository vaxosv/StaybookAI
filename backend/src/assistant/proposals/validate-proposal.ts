import { z } from 'zod';
import type { PostgresBookingStore } from '../../booking/postgres-booking.store';
import {
  cancelInput,
  expenseEditInput,
  expenseInput,
  paymentInput,
} from '../../booking/booking.schemas';
import { apartmentOptions } from './apartment-options';
import { answer } from './assistant-response.schema';
import { bookingConversation, friendlyMessage } from './booking-conversation';
import { propertyConversation, type propertyDraft } from './property-proposal';
import { reservationDraft } from './reservation-proposal';

// The model owns message understanding and returns an action plus structured
// draft. This router applies state rules and validates proposals before review.
export function validateProposal(
  { reservation, property, ...result }: z.infer<typeof answer>,
  records: Awaited<ReturnType<PostgresBookingStore['list']>>,
  pendingDraft: z.infer<typeof reservationDraft> | null = null,
  pendingPropertyDraft: z.infer<typeof propertyDraft> | null = null,
) {
  if (result.action === 'abandon') {
    if (pendingDraft)
      return { action: 'abandon' as const, message: 'Booking draft abandoned.', reservation: null, data: '' };
    if (pendingPropertyDraft)
      return { action: 'abandon' as const, message: 'Apartment change abandoned.', reservation: null, data: '' };
    return { action: 'none' as const, message: 'There is no booking draft to abandon.', data: '' };
  }
  if (result.action === 'availability')
    return apartmentOptions(reservation, records, pendingDraft);
  if (result.action === 'reservation' || (result.action === 'none' && reservation))
    return bookingConversation(reservation, records, pendingDraft);
  if (result.action === 'none' && property) {
    const inferredAction: 'property' | 'property-edit' | 'property-archive' =
      pendingPropertyDraft?.operation === 'archive'
        ? 'property-archive'
        : pendingPropertyDraft?.operation === 'edit' || property.existingPropertyId
          ? 'property-edit'
          : 'property';
    return propertyConversation(inferredAction, property, records, pendingPropertyDraft);
  }
  if (
    result.action === 'property' ||
    result.action === 'property-edit' ||
    result.action === 'property-archive'
  )
    return propertyConversation(result.action, property, records, pendingPropertyDraft);
  result.message = friendlyMessage(result.message, records);
  if (result.action === 'none') return { ...result, data: '' };
  const schemas = {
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
