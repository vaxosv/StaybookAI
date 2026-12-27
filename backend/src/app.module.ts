import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module';
import { AssistantModule } from './assistant/assistant.module';
import { AuthModule } from './auth/auth.module';
import { SessionModule } from './auth/session.module';
import { BillingModule } from './billing/billing.module';
import { BookingModule } from './booking/booking.module';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    SessionModule,
    EmailModule,
    AccountModule,
    BillingModule,
    AuthModule,
    BookingModule,
    AssistantModule,
  ],
})
export class AppModule {}
