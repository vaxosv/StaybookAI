import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { BillingModule } from '../billing/billing.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FirebaseAuthService } from './firebase-auth.service';
import { SessionModule } from './session.module';

@Module({
  imports: [SessionModule, AccountModule, BillingModule],
  controllers: [AuthController],
  providers: [AuthService, FirebaseAuthService],
})
export class AuthModule {}
