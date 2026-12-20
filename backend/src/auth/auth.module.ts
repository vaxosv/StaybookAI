import { Module } from '@nestjs/common';
import { POSTGRES } from '../database/database-token';
import { Pool } from 'pg';
import { AuthController } from './auth.controller';
import { ConnectionsController } from './connections.controller';
import { OAuthService } from './oauth.service';
import { ChatGptRegistrationService } from './providers/chatgpt-registration.service';
import { ChatGptAuthService } from './providers/chatgpt.service';
import { SessionService } from './session.service';
import { ACCOUNT_STORE } from './store-token';
import { PostgresStore } from './postgres-store';

@Module({
  controllers: [AuthController, ConnectionsController],
  providers: [
    { provide: ACCOUNT_STORE, useFactory: (pool: Pool) => new PostgresStore(pool), inject: [POSTGRES] },
    SessionService,
    OAuthService,
    ChatGptAuthService,
    ChatGptRegistrationService,
  ],
  exports: [SessionService, OAuthService],
})
export class AuthModule {}
