import { z } from 'zod';
import { propertyProposal } from './property-proposal';
import { reservationDraft } from './reservation-proposal';

export const answer = z.object({
  message: z.string(),
  action: z.enum([
    'none',
    'availability',
    'property',
    'property-edit',
    'property-archive',
    'reservation',
    'cancel',
    'expense',
    'expense-edit',
    'payment',
    'abandon',
  ]),
  reservation: reservationDraft.nullable(),
  property: propertyProposal.nullable(),
  data: z.string(),
});
