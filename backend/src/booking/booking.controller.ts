import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { z } from 'zod';
import { SessionService } from '../auth/session.service';
import { SchemaPipe } from '../http/schema.pipe';
import { BOOKING_STORE } from './booking-token';
import { bookingInput, expenseInput, propertyInput } from './booking-input';
import type { PostgresBookingStore } from './postgres-booking.store';
import { Inject } from '@nestjs/common';

@Controller('booking')
export class BookingController {
  constructor(
    private readonly sessions: SessionService,
    @Inject(BOOKING_STORE) private readonly store: PostgresBookingStore,
  ) {}
  @Get() list(@Req() req: Request) {
    return this.store.list(this.sessions.require(req).user.id);
  }
  @Post('property') property(
    @Req() req: Request,
    @Body(new SchemaPipe(propertyInput)) input: z.infer<typeof propertyInput>,
  ) {
    return this.store.property(this.sessions.require(req).user.id, input);
  }
  @Post('property-edit') propertyEdit(
    @Req() req: Request,
    @Body(new SchemaPipe(z.object({ id: z.string().min(1), data: propertyInput })))
    input: { id: string; data: z.infer<typeof propertyInput> },
  ) {
    return this.store.property(this.sessions.require(req).user.id, input.data, input.id);
  }
  @Post('expense-edit') expenseEdit(
    @Req() req: Request,
    @Body(new SchemaPipe(z.object({ id: z.string().min(1), data: expenseInput })))
    input: { id: string; data: z.infer<typeof expenseInput> },
  ) {
    return this.store.expense(this.sessions.require(req).user.id, input.data, input.id);
  }
  @Post('reservation') booking(
    @Req() req: Request,
    @Body(new SchemaPipe(z.object({ id: z.string().optional(), data: bookingInput })))
    input: { id?: string; data: z.infer<typeof bookingInput> },
  ) {
    return this.store.saveBooking(this.sessions.require(req).user.id, input.data, input.id);
  }
  @Post('cancel') cancel(
    @Req() req: Request,
    @Body(new SchemaPipe(z.object({ id: z.string().min(1) }))) input: { id: string },
  ) {
    return this.store.cancel(this.sessions.require(req).user.id, input.id);
  }
  @Post('payment') payment(
    @Req() req: Request,
    @Body(
      new SchemaPipe(
        z.object({
          bookingId: z.string().min(1),
          date: z.iso.date(),
          amountCents: z.number().int().positive().max(10000000000),
        }),
      ),
    )
    input: { bookingId: string; date: string; amountCents: number },
  ) {
    return this.store.payment(this.sessions.require(req).user.id, input);
  }
  @Post('expense') expense(
    @Req() req: Request,
    @Body(new SchemaPipe(expenseInput)) input: z.infer<typeof expenseInput>,
  ) {
    return this.store.expense(this.sessions.require(req).user.id, input);
  }
}
