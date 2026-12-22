import { Module } from '@nestjs/common';
import { POSTGRES } from '../database/database-token';
import { Pool } from 'pg';
import { AuthController } from './auth.controller';
import { SessionService } from './session.service';
import { ACCOUNT_STORE } from './store-token';
import { PostgresStore } from './postgres-store';

@Module({
  controllers: [AuthController],
  providers: [
    { provide: ACCOUNT_STORE, useFactory: (pool: Pool) => new PostgresStore(pool), inject: [POSTGRES] },
    SessionService,
  ],
  exports: [SessionService],
})
export class AuthModule {}
