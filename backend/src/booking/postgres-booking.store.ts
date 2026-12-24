import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { withTransaction } from '../database/transaction';
import { bookingInput, expenseInput, propertyInput } from './booking-input';

type Property = z.infer<typeof propertyInput>;
type Booking = z.infer<typeof bookingInput>;
type Expense = z.infer<typeof expenseInput>;
type Db = Pool | PoolClient;

export type BookingView = {
  id: string;
  propertyId: string;
  guest: string;
  contact: string;
  checkIn: string;
  checkOut: string;
  priceCents: number;
  paymentStatus: string;
  notes: string;
  canceled: boolean;
};

const bookingColumns = 'r.id, r.property_id AS "propertyId", r.guest, r.contact, r.check_in AS "checkIn", r.check_out AS "checkOut", r.price_cents AS "priceCents", r.payment_status AS "paymentStatus", r.notes, r.canceled';

export function day(value: string | Date) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function validate<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues[0]?.message ?? 'Invalid input.');
  return result.data;
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Builds numbered SQL placeholders so optional filters can be combined safely. */
export class Params {
  readonly values: unknown[];
  constructor(...initial: unknown[]) {
    this.values = [...initial];
  }
  add(value: unknown) {
    this.values.push(value);
    return '$' + this.values.length;
  }
}

function definedOnly<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<T>;
}

function bookingView(row: Record<string, unknown>): BookingView {
  return {
    id: String(row.id),
    propertyId: String(row.propertyId),
    guest: String(row.guest),
    contact: String(row.contact),
    checkIn: day(row.checkIn as string | Date),
    checkOut: day(row.checkOut as string | Date),
    priceCents: Number(row.priceCents),
    paymentStatus: String(row.paymentStatus),
    notes: String(row.notes),
    canceled: Boolean(row.canceled),
  };
}

/** Server-only repository. Every query is scoped to the authenticated owner. */
export class PostgresBookingStore {
  constructor(private readonly pool: Pool) {}

  inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return withTransaction(this.pool, work);
  }

  async list(owner: string) {
    const [properties, bookings, payments, expenses] = await Promise.all([
      this.pool.query('SELECT id, name, address, notes FROM staybook_properties WHERE owner=$1 AND NOT archived ORDER BY name', [owner]),
      this.pool.query('SELECT id, property_id AS "propertyId", guest, contact, check_in AS "checkIn", check_out AS "checkOut", price_cents AS "priceCents", payment_status AS "paymentStatus", notes, canceled FROM staybook_reservations WHERE owner=$1 ORDER BY check_in DESC', [owner]),
      this.pool.query('SELECT id, booking_id AS "bookingId", date, amount_cents AS "amountCents" FROM staybook_payments WHERE owner=$1 ORDER BY date DESC', [owner]),
      this.pool.query('SELECT id, property_id AS "propertyId", description, date, amount_cents AS "amountCents" FROM staybook_expenses WHERE owner=$1 ORDER BY date DESC', [owner]),
    ]);
    return {
      properties: properties.rows,
      bookings: bookings.rows.map(row => ({ ...row, checkIn: day(row.checkIn), checkOut: day(row.checkOut), priceCents: Number(row.priceCents), canceled: Number(row.canceled) })),
      payments: payments.rows.map(row => ({ ...row, date: day(row.date), amountCents: Number(row.amountCents) })),
      expenses: expenses.rows.map(row => ({ ...row, date: day(row.date), amountCents: Number(row.amountCents) })),
    };
  }

  async apartmentsList(owner: string, page: number, pageSize: number) {
    const result = await this.pool.query('SELECT id, name, address, notes FROM staybook_properties WHERE owner=$1 AND NOT archived ORDER BY name, id LIMIT $2 OFFSET $3', [owner, pageSize, (page - 1) * pageSize]);
    return result.rows;
  }

  async apartmentGet(owner: string, id: string) {
    const result = await this.pool.query('SELECT id, name, address, notes FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived', [owner, id]);
    if (!result.rowCount) throw new NotFoundException('Apartment not found.');
    return result.rows[0];
  }

  async bookingsFind(owner: string, filter: { propertyId?: string; from?: string; to?: string; includeCanceled: boolean; query?: string }, page: number, pageSize: number) {
    const params = new Params(owner);
    const where = ['r.owner=$1'];
    if (filter.propertyId) where.push(`r.property_id=${params.add(filter.propertyId)}`);
    if (filter.from) where.push(`r.check_out > ${params.add(filter.from)}::date`);
    if (filter.to) where.push(`r.check_in <= ${params.add(filter.to)}::date`);
    if (!filter.includeCanceled) where.push('NOT r.canceled');
    if (filter.query !== undefined) {
      const pattern = params.add(`%${escapeLike(filter.query.toLowerCase())}%`);
      where.push(`(LOWER(r.guest) LIKE ${pattern} OR LOWER(r.contact) LIKE ${pattern} OR LOWER(p.name) LIKE ${pattern})`);
    }
    const limit = params.add(pageSize);
    const offset = params.add((page - 1) * pageSize);
    const result = await this.pool.query(
      `SELECT ${bookingColumns} FROM staybook_reservations r LEFT JOIN staybook_properties p ON p.id=r.property_id AND p.owner=r.owner WHERE ${where.join(' AND ')} ORDER BY r.check_in, r.id LIMIT ${limit} OFFSET ${offset}`,
      params.values,
    );
    return result.rows.map(bookingView);
  }

  async bookingGet(owner: string, id: string) {
    const result = await this.pool.query(`SELECT ${bookingColumns} FROM staybook_reservations r WHERE r.owner=$1 AND r.id=$2`, [owner, id]);
    if (!result.rowCount) throw new NotFoundException('Booking not found.');
    return bookingView(result.rows[0]);
  }

  async availability(owner: string, checkIn: string, checkOut: string, propertyId?: string) {
    const apartments = propertyId
      ? await this.pool.query('SELECT id, name FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived', [owner, propertyId])
      : await this.pool.query('SELECT id, name FROM staybook_properties WHERE owner=$1 AND NOT archived ORDER BY name', [owner]);
    if (propertyId && !apartments.rowCount) throw new NotFoundException('Apartment not found.');
    const busy = await this.pool.query('SELECT DISTINCT property_id AS "propertyId" FROM staybook_reservations WHERE owner=$1 AND NOT canceled AND check_out > $2::date AND check_in < $3::date', [owner, checkIn, checkOut]);
    const busyIds = new Set(busy.rows.map(row => String(row.propertyId)));
    return apartments.rows.map(row => ({ id: row.id, name: row.name, available: !busyIds.has(String(row.id)) }));
  }

  async paymentsFind(owner: string, filter: { bookingId?: string; from?: string; to?: string }, page: number, pageSize: number) {
    const params = new Params(owner);
    const where = ['owner=$1'];
    if (filter.bookingId) where.push(`booking_id=${params.add(filter.bookingId)}`);
    if (filter.from) where.push(`date >= ${params.add(filter.from)}::date`);
    if (filter.to) where.push(`date <= ${params.add(filter.to)}::date`);
    const limit = params.add(pageSize);
    const offset = params.add((page - 1) * pageSize);
    const result = await this.pool.query(
      `SELECT id, booking_id AS "bookingId", date, amount_cents AS "amountCents" FROM staybook_payments WHERE ${where.join(' AND ')} ORDER BY date DESC, id LIMIT ${limit} OFFSET ${offset}`,
      params.values,
    );
    return result.rows.map(row => ({ id: String(row.id), bookingId: String(row.bookingId), date: day(row.date), amountCents: Number(row.amountCents) }));
  }

  async expensesFind(owner: string, filter: { propertyId?: string; from?: string; to?: string }, page: number, pageSize: number) {
    const params = new Params(owner);
    const where = ['owner=$1'];
    if (filter.propertyId) where.push(`property_id=${params.add(filter.propertyId)}`);
    if (filter.from) where.push(`date >= ${params.add(filter.from)}::date`);
    if (filter.to) where.push(`date <= ${params.add(filter.to)}::date`);
    const limit = params.add(pageSize);
    const offset = params.add((page - 1) * pageSize);
    const result = await this.pool.query(
      `SELECT id, property_id AS "propertyId", description, date, amount_cents AS "amountCents" FROM staybook_expenses WHERE ${where.join(' AND ')} ORDER BY date DESC, id LIMIT ${limit} OFFSET ${offset}`,
      params.values,
    );
    return result.rows.map(row => ({ id: String(row.id), propertyId: row.propertyId === null ? null : String(row.propertyId), description: String(row.description), date: day(row.date), amountCents: Number(row.amountCents) }));
  }

  /** Same formulas as the dashboard Reports view. */
  async reportsSummary(owner: string, from: string, to: string) {
    const [bookings, payments, expenses] = await Promise.all([
      this.pool.query('SELECT COALESCE(SUM(price_cents), 0) AS total FROM staybook_reservations WHERE owner=$1 AND NOT canceled AND check_in >= $2::date AND check_in <= $3::date', [owner, from, to]),
      this.pool.query('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM staybook_payments WHERE owner=$1 AND date >= $2::date AND date <= $3::date', [owner, from, to]),
      this.pool.query('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM staybook_expenses WHERE owner=$1 AND date >= $2::date AND date <= $3::date', [owner, from, to]),
    ]);
    const bookingValueCents = Number(bookings.rows[0].total);
    const paymentsCents = Number(payments.rows[0].total);
    const expensesCents = Number(expenses.rows[0].total);
    return { bookingValueCents, paymentsCents, expensesCents, cashFlowCents: paymentsCents - expensesCents, period: { from, to } };
  }

  async property(owner: string, input: Property, existingId?: string, db: Db = this.pool) {
    const id = existingId ?? randomUUID();
    if (existingId) {
      const result = await db.query('UPDATE staybook_properties SET name=$1,address=$2,notes=$3 WHERE owner=$4 AND id=$5 AND NOT archived', [input.name, input.address, input.notes, owner, id]);
      if (!result.rowCount) throw new NotFoundException('Apartment not found.');
    } else {
      await db.query('INSERT INTO staybook_properties(id,owner,name,address,notes) VALUES($1,$2,$3,$4,$5)', [id, owner, input.name, input.address, input.notes]);
    }
    return { id };
  }

  async editApartment(owner: string, id: string, patch: Partial<Property>) {
    return this.inTransaction(async client => {
      const current = await client.query('SELECT name, address, notes FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived FOR UPDATE', [owner, id]);
      if (!current.rowCount) throw new NotFoundException('Apartment not found.');
      const data = validate(propertyInput, { ...current.rows[0], ...definedOnly(patch) });
      return this.property(owner, data, id, client);
    });
  }

  async saveBooking(owner: string, input: Booking, existingId?: string, client?: PoolClient): Promise<{ id: string }> {
    if (!client) return this.inTransaction(tx => this.saveBooking(owner, input, existingId, tx));
    const id = existingId ?? randomUUID();
    // Locking the property row serializes all reservation writes for that property.
    const property = await client.query('SELECT id FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived FOR UPDATE', [owner, input.propertyId]);
    if (!property.rowCount) throw new BadRequestException('Apartment not found.');
    if (existingId) {
      const old = await client.query('SELECT id FROM staybook_reservations WHERE owner=$1 AND id=$2 AND NOT canceled FOR UPDATE', [owner, id]);
      if (!old.rowCount) throw new NotFoundException('Booking not found.');
    }
    const overlap = await client.query('SELECT id FROM staybook_reservations WHERE owner=$1 AND property_id=$2 AND NOT canceled AND id<>$3 AND check_in<$4::date AND check_out>$5::date', [owner, input.propertyId, id, input.checkOut, input.checkIn]);
    if (overlap.rowCount) throw new ConflictException('This apartment already has a booking for those dates.');
    const values = [input.propertyId, input.guest, input.contact, input.checkIn, input.checkOut, input.priceCents, input.paymentStatus, input.notes, owner, id];
    if (existingId) await client.query('UPDATE staybook_reservations SET property_id=$1,guest=$2,contact=$3,check_in=$4,check_out=$5,price_cents=$6,payment_status=$7,notes=$8 WHERE owner=$9 AND id=$10', values);
    else await client.query('INSERT INTO staybook_reservations(property_id,guest,contact,check_in,check_out,price_cents,payment_status,notes,owner,id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', values);
    return { id };
  }

  async editBooking(owner: string, id: string, patch: Partial<Booking>) {
    return this.inTransaction(async client => {
      const current = await client.query('SELECT property_id AS "propertyId", guest, contact, check_in AS "checkIn", check_out AS "checkOut", price_cents AS "priceCents", payment_status AS "paymentStatus", notes FROM staybook_reservations WHERE owner=$1 AND id=$2 AND NOT canceled FOR UPDATE', [owner, id]);
      if (!current.rowCount) throw new NotFoundException('Booking not found.');
      const row = current.rows[0];
      const data = validate(bookingInput, {
        ...row,
        checkIn: day(row.checkIn),
        checkOut: day(row.checkOut),
        priceCents: Number(row.priceCents),
        ...definedOnly(patch),
      });
      return this.saveBooking(owner, data, id, client);
    });
  }

  async cancel(owner: string, id: string, db: Db = this.pool) {
    const result = await db.query('UPDATE staybook_reservations SET canceled=true WHERE owner=$1 AND id=$2 AND NOT canceled', [owner, id]);
    if (result.rowCount) return { ok: true };
    const existing = await db.query('SELECT canceled FROM staybook_reservations WHERE owner=$1 AND id=$2', [owner, id]);
    if (!existing.rowCount) throw new NotFoundException('Booking not found.');
    return { ok: true };
  }

  async expense(owner: string, input: Expense, existingId?: string, db: Db = this.pool) {
    if (input.propertyId) {
      const property = await db.query('SELECT id FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived', [owner, input.propertyId]);
      if (!property.rowCount) throw new BadRequestException('Apartment not found.');
    }
    const id = existingId ?? randomUUID();
    const values = [input.propertyId, input.description, input.date, input.amountCents, owner, id];
    if (existingId) {
      const result = await db.query('UPDATE staybook_expenses SET property_id=$1,description=$2,date=$3,amount_cents=$4 WHERE owner=$5 AND id=$6', values);
      if (!result.rowCount) throw new NotFoundException('Expense not found.');
    } else await db.query('INSERT INTO staybook_expenses(property_id,description,date,amount_cents,owner,id) VALUES($1,$2,$3,$4,$5,$6)', values);
    return { id };
  }

  async editExpense(owner: string, id: string, patch: Partial<Expense>) {
    return this.inTransaction(async client => {
      const current = await client.query('SELECT property_id AS "propertyId", description, date, amount_cents AS "amountCents" FROM staybook_expenses WHERE owner=$1 AND id=$2 FOR UPDATE', [owner, id]);
      if (!current.rowCount) throw new NotFoundException('Expense not found.');
      const row = current.rows[0];
      const data = validate(expenseInput, {
        ...row,
        propertyId: row.propertyId === null ? null : String(row.propertyId),
        date: day(row.date),
        amountCents: Number(row.amountCents),
        ...definedOnly(patch),
      });
      return this.expense(owner, data, id, client);
    });
  }

  async payment(owner: string, input: { bookingId: string; date: string; amountCents: number }, db: Db = this.pool) {
    const id = randomUUID();
    const result = await db.query('INSERT INTO staybook_payments(id,owner,booking_id,date,amount_cents) SELECT $1,$2,id,$4::date,$5::bigint FROM staybook_reservations WHERE owner=$2 AND id=$3', [id, owner, input.bookingId, input.date, input.amountCents]);
    if (!result.rowCount) throw new NotFoundException('Booking not found.');
    return { id };
  }
}
