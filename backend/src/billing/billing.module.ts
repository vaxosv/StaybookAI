import { Module } from '@nestjs/common';
import { SessionModule } from '../auth/session.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PostgresBillingStore } from './postgres-billing.store';

@Module({
  imports: [SessionModule],
  controllers: [BillingController],
  providers: [PostgresBillingStore, BillingService],
  exports: [BillingService],
})
export class BillingModule {}
