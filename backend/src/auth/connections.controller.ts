import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { catchError, concatMap, defer, from, map, of } from 'rxjs';
import { z } from 'zod';
import { origin, preview } from '../config';
import { SchemaPipe } from '../http/schema.pipe';
import { SessionService } from './session.service';
import { OAuthService } from './oauth.service';

const selection = z.strictObject({ provider: z.enum(['local', 'openrouter']) });

@Controller()
export class ConnectionsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly oauth: OAuthService,
  ) {}

  @Post('connect')
  async begin(
    @Req() request: Request,
    @Body(new SchemaPipe(selection)) { provider }: z.infer<typeof selection>,
  ) {
    const session = this.sessions.require(request);
    if (session.activeAnalysis) throw new BadRequestException('An analysis is already running.');
    if (session.connection && session.connection.provider !== 'local') {
      throw new BadRequestException('Disconnect the current provider first.');
    }
    if (provider !== 'local') return { url: await this.oauth.begin(session, provider) };
    if (!preview) throw new ForbiddenException();
    this.sessions.local(session);
    return { session: await this.sessions.describe(session) };
  }

  @Get('connect/callback')
  callback(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return defer(() => this.oauth.complete$(this.sessions.require(request), request.query)).pipe(
      map(() => 'connected'),
      catchError(() => of('failed')),
      map((status) => {
        response.redirect(303, origin + '/?auth=' + status);
      }),
    );
  }

  @Post('disconnect')
  disconnect(@Req() request: Request) {
    return defer(() => {
      this.sessions.require(request);
      return from(this.sessions.disconnectAndRotate(request)).pipe(
        concatMap((next) => this.sessions.describe(next)),
      );
    });
  }
}
