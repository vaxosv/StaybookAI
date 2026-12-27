import { z } from 'zod';
import { reservationDraft } from './reservation-proposal';

export const answer = z.object({
  message: z.string(),
  action: z.enum([
    'none',
    'availability',
    'property',
    'property-edit',
    'reservation',
    'cancel',
    'expense',
    'expense-edit',
    'payment',
    'abandon',
  ]),
  reservation: reservationDraft.nullable(),
  data: z.string(),
});
