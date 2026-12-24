import { z } from 'zod';

const date = z.iso.date();
const text = z.string().trim().max(500);
export const propertyInput = z.object({
  name: text.min(1),
  address: text.default(''),
  notes: text.default(''),
});
export const bookingInput = z
  .object({
    propertyId: z.string().min(1),
    guest: text.min(1),
    contact: text.default(''),
    checkIn: date,
    checkOut: date,
    priceCents: z.number().int().nonnegative().max(10000000000),
    paymentStatus: z.enum(['unpaid', 'partial', 'paid']),
    notes: text.default(''),
  })
  .refine((v) => v.checkOut > v.checkIn, 'Checkout must be after check-in.');
export const expenseInput = z.object({
  propertyId: z.string().nullable(),
  description: text.min(1),
  date,
  amountCents: z.number().int().nonnegative().max(10000000000),
});
export const paymentInput = z.object({
  bookingId: z.string().min(1),
  date,
  amountCents: z.number().int().positive().max(10000000000),
});
