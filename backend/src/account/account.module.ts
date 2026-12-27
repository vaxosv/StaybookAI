import { Module } from '@nestjs/common';
import { SessionModule } from '../auth/session.module';
import { EmailModule } from '../email/email.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { PostgresAccountStore } from './postgres-account.store';

@Module({
  imports: [SessionModule, EmailModule],
  controllers: [AccountController],
  providers: [PostgresAccountStore, AccountService],
  exports: [AccountService],
})
export class AccountModule {}
