import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { z } from 'zod';
import { DATABASE_POOL } from '../database/database.constants';
import { bookingInput, expenseInput, propertyInput } from './booking.schemas';

type Property = z.infer<typeof propertyInput>;
type Booking = z.infer<typeof bookingInput>;
type Expense = z.infer<typeof expenseInput>;

/** Server-only repository. Every query is scoped to the authenticated owner. */
@Injectable()
export class PostgresBookingStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async list(owner: string) {
    const [properties, archivedProperties, bookings, payments, expenses] = await Promise.all([
      this.pool.query('SELECT id, name, address, notes FROM staybook_properties WHERE owner=$1 AND NOT archived ORDER BY name', [owner]),
      this.pool.query('SELECT id, name, address, notes FROM staybook_properties WHERE owner=$1 AND archived ORDER BY name', [owner]),
      this.pool.query('SELECT id, property_id AS "propertyId", guest, contact, check_in AS "checkIn", check_out AS "checkOut", price_cents AS "priceCents", payment_status AS "paymentStatus", notes, canceled FROM staybook_reservations WHERE owner=$1 ORDER BY check_in DESC', [owner]),
      this.pool.query('SELECT id, booking_id AS "bookingId", date, amount_cents AS "amountCents" FROM staybook_payments WHERE owner=$1 ORDER BY date DESC', [owner]),
      this.pool.query('SELECT id, property_id AS "propertyId", description, date, amount_cents AS "amountCents" FROM staybook_expenses WHERE owner=$1 ORDER BY date DESC', [owner]),
    ]);
    const date = (value: string | Date) => value instanceof Date ? value.toISOString().slice(0, 10) : value;
    return {
      properties: properties.rows,
      archivedProperties: archivedProperties.rows,
      bookings: bookings.rows.map(row => ({ ...row, checkIn: date(row.checkIn), checkOut: date(row.checkOut), priceCents: Number(row.priceCents), canceled: Number(row.canceled) })),
      payments: payments.rows.map((row: { date: string | Date; amountCents: number | string }) => ({ ...row, date: date(row.date), amountCents: Number(row.amountCents) })),
      expenses: expenses.rows.map((row: { date: string | Date; amountCents: number | string }) => ({ ...row, date: date(row.date), amountCents: Number(row.amountCents) })),
    };
  }

  async property(owner: string, input: Property, existingId?: string) {
    const id = existingId ?? randomUUID();
    if (existingId) {
      const result = await this.pool.query('UPDATE staybook_properties SET name=$1,address=$2,notes=$3 WHERE owner=$4 AND id=$5 AND NOT archived', [input.name, input.address, input.notes, owner, id]);
      if (!result.rowCount) throw new NotFoundException('Apartment not found.');
    } else {
      await this.pool.query('INSERT INTO staybook_properties(id,owner,name,address,notes) VALUES($1,$2,$3,$4,$5)', [id, owner, input.name, input.address, input.notes]);
    }
    return { id };
  }

  async archiveProperty(owner: string, id: string) {
    const result = await this.pool.query('UPDATE staybook_properties SET archived=true WHERE owner=$1 AND id=$2 AND NOT archived', [owner, id]);
    if (!result.rowCount) throw new NotFoundException('Apartment not found.');
    return { ok: true as const };
  }

  async saveBooking(owner: string, input: Booking, existingId?: string) {
    const id = existingId ?? randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Locking the property row serializes all reservation writes for that property.
      const property = await client.query('SELECT id, archived FROM staybook_properties WHERE owner=$1 AND id=$2 FOR UPDATE', [owner, input.propertyId]);
      if (!property.rowCount) throw new BadRequestException('Apartment not found.');
      let currentPropertyId: string | null = null;
      if (existingId) {
        const old = await client.query('SELECT id, property_id AS "propertyId" FROM staybook_reservations WHERE owner=$1 AND id=$2 AND NOT canceled FOR UPDATE', [owner, id]);
        if (!old.rowCount) throw new NotFoundException('Booking not found.');
        currentPropertyId = old.rows[0].propertyId;
      }
      if (property.rows[0].archived && currentPropertyId !== input.propertyId)
        throw new BadRequestException('Apartment not found.');
      const overlap = await client.query('SELECT id FROM staybook_reservations WHERE owner=$1 AND property_id=$2 AND NOT canceled AND id<>$3 AND check_in<$4::date AND check_out>$5::date', [owner, input.propertyId, id, input.checkOut, input.checkIn]);
      if (overlap.rowCount) throw new ConflictException('This apartment already has a booking for those dates.');
      const values = [input.propertyId, input.guest, input.contact, input.checkIn, input.checkOut, input.priceCents, input.paymentStatus, input.notes, owner, id];
      if (existingId) await client.query('UPDATE staybook_reservations SET property_id=$1,guest=$2,contact=$3,check_in=$4,check_out=$5,price_cents=$6,payment_status=$7,notes=$8 WHERE owner=$9 AND id=$10', values);
      else await client.query('INSERT INTO staybook_reservations(property_id,guest,contact,check_in,check_out,price_cents,payment_status,notes,owner,id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', values);
      await client.query('COMMIT');
      return { id };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async cancel(owner: string, id: string) {
    const result = await this.pool.query('UPDATE staybook_reservations SET canceled=true WHERE owner=$1 AND id=$2 AND NOT canceled', [owner, id]);
    if (!result.rowCount) throw new NotFoundException('Booking not found.');
    return { ok: true };
  }

  async expense(owner: string, input: Expense, existingId?: string) {
    if (input.propertyId) {
      const property = await this.pool.query('SELECT id FROM staybook_properties WHERE owner=$1 AND id=$2 AND NOT archived', [owner, input.propertyId]);
      if (!property.rowCount) throw new BadRequestException('Apartment not found.');
    }
    const id = existingId ?? randomUUID();
    const values = [input.propertyId, input.description, input.date, input.amountCents, owner, id];
    if (existingId) {
      const result = await this.pool.query('UPDATE staybook_expenses SET property_id=$1,description=$2,date=$3,amount_cents=$4 WHERE owner=$5 AND id=$6', values);
      if (!result.rowCount) throw new NotFoundException('Expense not found.');
    } else await this.pool.query('INSERT INTO staybook_expenses(property_id,description,date,amount_cents,owner,id) VALUES($1,$2,$3,$4,$5,$6)', values);
    return { id };
  }

  async payment(owner: string, input: { bookingId: string; date: string; amountCents: number }) {
    const id = randomUUID();
    const result = await this.pool.query('INSERT INTO staybook_payments(id,owner,booking_id,date,amount_cents) SELECT $1,$2,id,$4::date,$5::bigint FROM staybook_reservations WHERE owner=$2 AND id=$3', [id, owner, input.bookingId, input.date, input.amountCents]);
    if (!result.rowCount) throw new NotFoundException('Booking not found.');
    return { id };
  }
}
