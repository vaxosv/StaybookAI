import { Body, Controller, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SessionService } from '../auth/session.service';
import { SchemaPipe } from '../common/http/schema.pipe';
import { BillingService } from './billing.service';
import { captureOrder } from './billing.schemas';

@Controller('subscription')
export class BillingController {
  constructor(
    private readonly sessions: SessionService,
    private readonly billing: BillingService,
  ) {}

  @Post('paypal/orders')
  createOrder(@Req() request: Request) {
    const { user } = this.sessions.require(request);
    return this.billing.createOrder(user.id);
  }

  @Post('paypal/capture')
  captureOrder(
    @Req() request: Request,
    @Body(new SchemaPipe(captureOrder)) body: { orderId: string },
  ) {
    const { user } = this.sessions.require(request);
    return this.billing.captureOrder(user.id, body.orderId);
  }

  @Post('unsubscribe')
  unsubscribe(@Req() request: Request) {
    const { user } = this.sessions.require(request);
    return this.billing.unsubscribe(user.id);
  }
}
