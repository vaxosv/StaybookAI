import { Body, Controller, ForbiddenException, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { concatMap, defer, from } from 'rxjs';
import { z } from 'zod';
import { preview } from '../config';
import { SchemaPipe } from '../http/schema.pipe';
import { SessionService } from './session.service';
import { verifyFirebaseGoogle$ } from './providers/firebase';

const login = z.strictObject({ idToken: z.string().min(1).max(16384) });

@Controller()
export class AuthController {
  constructor(
    private readonly sessions: SessionService,
  ) {}

  @Get('session')
  status(@Req() request: Request) {
    return this.sessions.describe(this.sessions.lookup(request));
  }

  @Post('auth/local')
  async local(@Req() request: Request) {
    if (!preview) throw new ForbiddenException();
    const session = await this.sessions.create(request, 'local', 'Local guest');
    return this.sessions.describe(session);
  }

  @Post('auth/google')
  google(
    @Req() request: Request,
    @Body(new SchemaPipe(login)) body: z.infer<typeof login>,
  ) {
    return verifyFirebaseGoogle$(body.idToken).pipe(
      concatMap(async (user) => this.sessions.describe(await this.sessions.create(request, user.id, user.name))),
    );
  }

  @Post('subscription/subscribe')
  subscribe(@Req() request: Request) {
    return this.sessions.subscribe(request);
  }

  @Post('subscription/unsubscribe')
  unsubscribe(@Req() request: Request) {
    return this.sessions.unsubscribe(request);
  }

  @Post('auth/logout')
  logout(@Req() request: Request) {
    return defer(() => {
      return from(this.sessions.logout(request)).pipe(
        concatMap(() => this.sessions.describe()),
      );
    });
  }
}
