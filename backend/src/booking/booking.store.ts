import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { database } from '../config';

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
type Property = z.infer<typeof propertyInput>;
type Booking = z.infer<typeof bookingInput>;
type Expense = z.infer<typeof expenseInput>;

@Injectable()
export class BookingStore implements OnModuleDestroy {
  private readonly db: DatabaseSync;
  constructor() {
    if (database !== ':memory:') mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(database);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS booking_properties (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, notes TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS booking_reservations (id TEXT PRIMARY KEY, owner TEXT NOT NULL, property_id TEXT NOT NULL, guest TEXT NOT NULL, contact TEXT NOT NULL, check_in TEXT NOT NULL, check_out TEXT NOT NULL, price_cents INTEGER NOT NULL, payment_status TEXT NOT NULL, notes TEXT NOT NULL, canceled INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS booking_reservation_owner ON booking_reservations(owner, property_id, check_in, check_out);
      CREATE TABLE IF NOT EXISTS booking_payments (id TEXT PRIMARY KEY, owner TEXT NOT NULL, booking_id TEXT NOT NULL, date TEXT NOT NULL, amount_cents INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS booking_expenses (id TEXT PRIMARY KEY, owner TEXT NOT NULL, property_id TEXT, description TEXT NOT NULL, date TEXT NOT NULL, amount_cents INTEGER NOT NULL);
    `);
  }
  list(owner: string) {
    return {
      properties: this.db
        .prepare(
          'SELECT id, name, address, notes FROM booking_properties WHERE owner=? AND archived=0 ORDER BY name',
        )
        .all(owner),
      bookings: this.db
        .prepare(
          'SELECT id, property_id AS propertyId, guest, contact, check_in AS checkIn, check_out AS checkOut, price_cents AS priceCents, payment_status AS paymentStatus, notes, canceled FROM booking_reservations WHERE owner=? ORDER BY check_in DESC',
        )
        .all(owner),
      payments: this.db
        .prepare(
          'SELECT id, booking_id AS bookingId, date, amount_cents AS amountCents FROM booking_payments WHERE owner=? ORDER BY date DESC',
        )
        .all(owner),
      expenses: this.db
        .prepare(
          'SELECT id, property_id AS propertyId, description, date, amount_cents AS amountCents FROM booking_expenses WHERE owner=? ORDER BY date DESC',
        )
        .all(owner),
    };
  }
  property(owner: string, input: Property, id?: string) {
    const editing = id !== undefined;
    id ??= randomUUID();
    const existing = this.db
      .prepare('SELECT id FROM booking_properties WHERE owner=? AND id=? AND archived=0')
      .get(owner, id);
    if (existing)
      this.db
        .prepare('UPDATE booking_properties SET name=?, address=?, notes=? WHERE owner=? AND id=?')
        .run(input.name, input.address, input.notes, owner, id);
    else {
      if (editing) throw new NotFoundException('Apartment not found.');
      this.db
        .prepare('INSERT INTO booking_properties(id,owner,name,address,notes) VALUES(?,?,?,?,?)')
        .run(id, owner, input.name, input.address, input.notes);
    }
    return { id };
  }
  saveBooking(owner: string, input: Booking, id?: string) {
    const bookingId = id ?? randomUUID();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (
        !this.db
          .prepare('SELECT id FROM booking_properties WHERE owner=? AND id=? AND archived=0')
          .get(owner, input.propertyId)
      )
        throw new BadRequestException('Apartment not found.');
      if (
        id &&
        !this.db
          .prepare('SELECT id FROM booking_reservations WHERE owner=? AND id=? AND canceled=0')
          .get(owner, id)
      )
        throw new NotFoundException('Booking not found.');
      if (
        this.db
          .prepare(
            'SELECT id FROM booking_reservations WHERE owner=? AND property_id=? AND canceled=0 AND id<>? AND check_in<? AND check_out>?',
          )
          .get(owner, input.propertyId, bookingId, input.checkOut, input.checkIn)
      )
        throw new ConflictException('This apartment already has a booking for those dates.');
      if (id)
        this.db
          .prepare(
            'UPDATE booking_reservations SET property_id=?,guest=?,contact=?,check_in=?,check_out=?,price_cents=?,payment_status=?,notes=? WHERE owner=? AND id=?',
          )
          .run(
            input.propertyId,
            input.guest,
            input.contact,
            input.checkIn,
            input.checkOut,
            input.priceCents,
            input.paymentStatus,
            input.notes,
            owner,
            id,
          );
      else
        this.db
          .prepare(
            'INSERT INTO booking_reservations(id,owner,property_id,guest,contact,check_in,check_out,price_cents,payment_status,notes) VALUES(?,?,?,?,?,?,?,?,?,?)',
          )
          .run(
            bookingId,
            owner,
            input.propertyId,
            input.guest,
            input.contact,
            input.checkIn,
            input.checkOut,
            input.priceCents,
            input.paymentStatus,
            input.notes,
          );
      this.db.exec('COMMIT');
      return { id: bookingId };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  cancel(owner: string, id: string) {
    if (
      !this.db
        .prepare('UPDATE booking_reservations SET canceled=1 WHERE owner=? AND id=? AND canceled=0')
        .run(owner, id).changes
    )
      throw new NotFoundException('Booking not found.');
    return { ok: true };
  }
  expense(owner: string, input: Expense, expenseId?: string) {
    if (
      input.propertyId &&
      !this.db
        .prepare('SELECT id FROM booking_properties WHERE owner=? AND id=? AND archived=0')
        .get(owner, input.propertyId)
    )
      throw new BadRequestException('Apartment not found.');
    const id = expenseId ?? randomUUID();
    if (expenseId) {
      if (
        !this.db
          .prepare(
            'UPDATE booking_expenses SET property_id=?,description=?,date=?,amount_cents=? WHERE owner=? AND id=?',
          )
          .run(input.propertyId, input.description, input.date, input.amountCents, owner, id).changes
      )
        throw new NotFoundException('Expense not found.');
    } else
      this.db
        .prepare('INSERT INTO booking_expenses VALUES(?,?,?,?,?,?)')
        .run(id, owner, input.propertyId, input.description, input.date, input.amountCents);
    return { id };
  }
  payment(owner: string, input: { bookingId: string; date: string; amountCents: number }) {
    if (
      !this.db
        .prepare('SELECT id FROM booking_reservations WHERE owner=? AND id=?')
        .get(owner, input.bookingId)
    )
      throw new NotFoundException('Booking not found.');
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO booking_payments VALUES(?,?,?,?,?)')
      .run(id, owner, input.bookingId, input.date, input.amountCents);
    return { id };
  }
  onModuleDestroy() {
    this.db.close();
  }
}
