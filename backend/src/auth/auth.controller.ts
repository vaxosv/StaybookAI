import { Body, Controller, ForbiddenException, Get, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { defer, map } from 'rxjs';
import { z } from 'zod';
import { preview } from '../config';
import { SchemaPipe } from '../http/schema.pipe';
import { SessionService } from './session.service';
import { OAuthService } from './oauth.service';
import { verifyFirebaseGoogle$ } from './providers/firebase';

const login = z.strictObject({ idToken: z.string().min(1).max(16384) });

@Controller()
export class AuthController {
  constructor(
    private readonly sessions: SessionService,
    private readonly oauth: OAuthService,
  ) {}

  @Get('session')
  status(@Req() request: Request) {
    return this.sessions.describe(this.sessions.lookup(request));
  }

  @Post('auth/local')
  local(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (!preview) throw new ForbiddenException();
    const session = this.sessions.create(request, response, 'local', 'Local guest');
    return this.sessions.describe(session);
  }

  @Post('auth/google')
  google(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new SchemaPipe(login)) body: z.infer<typeof login>,
  ) {
    return verifyFirebaseGoogle$(body.idToken).pipe(
      map((user) => this.sessions.describe(this.sessions.create(request, response, user.id, user.name))),
    );
  }

  @Post('auth/logout')
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return defer(() => {
      const connection = this.sessions.lookup(request)?.connection;
      this.sessions.logout(request, response);
      return this.oauth.revoke$(connection).pipe(map(() => this.sessions.describe()));
    });
  }
}
