import { Module } from '@nestjs/common';
import { database } from '../config';
import { AuthController } from './auth.controller';
import { ConnectionsController } from './connections.controller';
import { OAuthService } from './oauth.service';
import { ChatGptRegistrationService } from './providers/chatgpt-registration.service';
import { ChatGptAuthService } from './providers/chatgpt.service';
import { SessionService } from './session.service';
import { Store } from './store';

@Module({
  controllers: [AuthController, ConnectionsController],
  providers: [
    { provide: Store, useFactory: () => new Store(database) },
    SessionService,
    OAuthService,
    ChatGptAuthService,
    ChatGptRegistrationService,
  ],
  exports: [SessionService, OAuthService],
})
export class AuthModule {}
