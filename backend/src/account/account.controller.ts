import { Body, Controller, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SessionService } from '../auth/session.service';
import { SchemaPipe } from '../common/http/schema.pipe';
import { AccountService } from './account.service';
import { saveEmail, verifyEmail } from './account.schemas';

@Controller('account/email')
export class AccountController {
  constructor(
    private readonly sessions: SessionService,
    private readonly accounts: AccountService,
  ) {}

  @Post()
  saveEmail(
    @Req() request: Request,
    @Body(new SchemaPipe(saveEmail)) body: { email: string },
  ) {
    const session = this.sessions.require(request);
    return this.accounts.updateEmail(session.user.id, body.email);
  }

  @Post('resend')
  resendEmail(@Req() request: Request) {
    const session = this.sessions.require(request);
    return this.accounts.resendEmail(session.user.id);
  }

  @Post('verify')
  verifyEmail(@Body(new SchemaPipe(verifyEmail)) body: { token: string }) {
    return this.accounts.verifyEmail(body.token);
  }
}
