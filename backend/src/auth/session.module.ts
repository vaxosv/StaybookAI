import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.constants';
import { PostgresSessionStore } from './postgres-session-store';
import { SessionService } from './session.service';

@Module({
  providers: [
    SessionService,
    {
      provide: PostgresSessionStore,
      useFactory: (pool: Pool) => new PostgresSessionStore(pool),
      inject: [DATABASE_POOL],
    },
  ],
  exports: [SessionService, PostgresSessionStore],
})
export class SessionModule {}
