import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SessionService } from '../auth/session.service';
import { SchemaPipe } from '../common/http/schema.pipe';
import {
  bookingInput,
  cancelInput,
  expenseEditInput,
  expenseInput,
  paymentInput,
  propertyArchiveInput,
  propertyEditInput,
  propertyInput,
  reservationPayloadInput,
} from './booking.schemas';
import { PostgresBookingStore } from './postgres-booking.store';
import type { z } from 'zod';

@Controller('booking')
export class BookingController {
  constructor(
    private readonly sessions: SessionService,
    private readonly store: PostgresBookingStore,
  ) {}

  @Get()
  list(@Req() req: Request) {
    return this.store.list(this.sessions.require(req).user.id);
  }

  @Post('property')
  property(
    @Req() req: Request,
    @Body(new SchemaPipe(propertyInput)) input: z.infer<typeof propertyInput>,
  ) {
    return this.store.property(this.sessions.require(req).user.id, input);
  }

  @Post('property-edit')
  propertyEdit(
    @Req() req: Request,
    @Body(new SchemaPipe(propertyEditInput)) input: z.infer<typeof propertyEditInput>,
  ) {
    return this.store.property(this.sessions.require(req).user.id, input.data, input.id);
  }

  @Post('property-archive')
  propertyArchive(
    @Req() req: Request,
    @Body(new SchemaPipe(propertyArchiveInput)) input: z.infer<typeof propertyArchiveInput>,
  ) {
    return this.store.archiveProperty(this.sessions.require(req).user.id, input.id);
  }

  @Post('expense-edit')
  expenseEdit(
    @Req() req: Request,
    @Body(new SchemaPipe(expenseEditInput)) input: z.infer<typeof expenseEditInput>,
  ) {
    return this.store.expense(this.sessions.require(req).user.id, input.data, input.id);
  }

  @Post('reservation')
  booking(
    @Req() req: Request,
    @Body(new SchemaPipe(reservationPayloadInput)) input: { id?: string; data: z.infer<typeof bookingInput> },
  ) {
    return this.store.saveBooking(this.sessions.require(req).user.id, input.data, input.id);
  }

  @Post('cancel')
  cancel(
    @Req() req: Request,
    @Body(new SchemaPipe(cancelInput)) input: { id: string },
  ) {
    return this.store.cancel(this.sessions.require(req).user.id, input.id);
  }

  @Post('payment')
  payment(
    @Req() req: Request,
    @Body(new SchemaPipe(paymentInput)) input: { bookingId: string; date: string; amountCents: number },
  ) {
    return this.store.payment(this.sessions.require(req).user.id, input);
  }

  @Post('expense')
  expense(
    @Req() req: Request,
    @Body(new SchemaPipe(expenseInput)) input: z.infer<typeof expenseInput>,
  ) {
    return this.store.expense(this.sessions.require(req).user.id, input);
  }
}
