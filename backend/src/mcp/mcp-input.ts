import { z } from 'zod';

const id = z.string().min(1).max(100);
const date = z.iso.date();
const text = (max: number) => z.string().trim().max(max);
const money = z.number().int().nonnegative().max(10000000000);
const page = z.number().int().min(1).default(1);
const pageSize = z.number().int().min(1).max(50).default(20);
const idempotencyKey = z.string().min(1).max(200).optional().describe('Reuse the same key when retrying the same intended action.');
const paymentStatus = z.enum(['unpaid', 'partial', 'paid']);
const includeCanceled = z.boolean().default(false);
const rangeOk = (value: { from?: string; to?: string }) => !value.from || !value.to || value.from <= value.to;
const rangeMessage = 'from must be on or before to.';
const changesSomething = (idKey: string) => (value: Record<string, unknown>) =>
  Object.keys(value).some(key => key !== idKey && value[key] !== undefined);
const noChangeMessage = 'Provide at least one field to change.';

export const apartmentsListInput = z.object({ page, pageSize });
export const apartmentsGetInput = z.object({ apartmentId: id });
export const apartmentsAddInput = z.object({
  name: text(500).min(1),
  address: text(500).optional(),
  notes: text(500).optional(),
  idempotencyKey,
});
export const apartmentsEditInput = z.object({
  apartmentId: id,
  name: text(500).min(1).optional(),
  address: text(500).optional(),
  notes: text(500).optional(),
}).refine(changesSomething('apartmentId'), noChangeMessage);

export const bookingsListInput = z.object({
  propertyId: id.optional(),
  from: date.optional(),
  to: date.optional(),
  includeCanceled,
  page,
  pageSize,
}).refine(rangeOk, rangeMessage);
export const bookingsSearchInput = z.object({
  query: z.string().trim().min(1).max(200),
  includeCanceled,
  page,
  pageSize,
});
export const bookingsGetInput = z.object({ bookingId: id });
export const bookingsCreateInput = z.object({
  propertyId: id,
  guest: text(500).min(1),
  contact: text(500).optional(),
  checkIn: date,
  checkOut: date,
  priceCents: money,
  paymentStatus: paymentStatus.default('unpaid'),
  notes: text(500).optional(),
  idempotencyKey,
});
export const bookingsEditInput = z.object({
  bookingId: id,
  propertyId: id.optional(),
  guest: text(500).min(1).optional(),
  contact: text(500).optional(),
  checkIn: date.optional(),
  checkOut: date.optional(),
  priceCents: money.optional(),
  paymentStatus: paymentStatus.optional(),
  notes: text(500).optional(),
}).refine(changesSomething('bookingId'), noChangeMessage);
export const bookingsCancelInput = z.object({ bookingId: id });

export const availabilityInput = z.object({
  propertyId: id.optional(),
  checkIn: date,
  checkOut: date,
}).refine(value => value.checkOut > value.checkIn, 'Checkout must be after check-in.');

export const paymentsListInput = z.object({
  bookingId: id.optional(),
  from: date.optional(),
  to: date.optional(),
  page,
  pageSize,
}).refine(rangeOk, rangeMessage);
export const paymentsRecordInput = z.object({
  bookingId: id,
  date,
  amountCents: z.number().int().positive().max(10000000000),
  idempotencyKey,
});

export const expensesListInput = z.object({
  propertyId: id.optional(),
  from: date.optional(),
  to: date.optional(),
  page,
  pageSize,
}).refine(rangeOk, rangeMessage);
export const expensesAddInput = z.object({
  description: text(500).min(1),
  date,
  amountCents: money,
  propertyId: id.nullable().optional(),
  idempotencyKey,
});
export const expensesEditInput = z.object({
  expenseId: id,
  description: text(500).min(1).optional(),
  date: date.optional(),
  amountCents: money.optional(),
  propertyId: id.nullable().optional(),
}).refine(changesSomething('expenseId'), noChangeMessage);

export const reportsSummaryInput = z.object({ from: date, to: date }).refine(rangeOk, rangeMessage);
