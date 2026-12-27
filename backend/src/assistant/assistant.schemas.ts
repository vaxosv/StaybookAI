import { z } from 'zod';
import { propertyDraft } from './proposals/property-proposal';
import { reservationDraft } from './proposals/reservation-proposal';

export const assistantRequest = z.object({
  message: z.string().trim().min(1).max(4000),
  today: z.iso.date().optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
    .max(12)
    .default([]),
  draft: reservationDraft.nullable().optional(),
  propertyDraft: propertyDraft.nullable().optional(),
  selection: z
    .object({
      field: z.literal('propertyId'),
      value: z.string().min(1).max(100),
    })
    .optional(),
});

export type AssistantRequest = z.infer<typeof assistantRequest>;
