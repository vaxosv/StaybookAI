import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { SessionService } from '../auth/session.service';
import { withClientDisconnect$ } from '../common/http/client-disconnect';
import { SchemaPipe } from '../common/http/schema.pipe';
import { AssistantService } from './assistant.service';
import { assistantRequest, type AssistantRequest } from './assistant.schemas';

@Controller('booking/assistant')
export class AssistantController {
  constructor(
    private readonly sessions: SessionService,
    private readonly assistant: AssistantService,
  ) {}

  @Get('usage')
  currentUsage(@Req() req: Request) {
    const session = this.sessions.require(req);
    return this.assistant.currentUsage(session.user.id);
  }

  @Post()
  @HttpCode(200)
  ask(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-staybook-request') requestId: string | undefined,
    @Headers('x-staybook-session') marker: string | undefined,
    @Body(new SchemaPipe(assistantRequest)) input: AssistantRequest,
  ) {
    const session = this.sessions.require(req);
    if (!marker || marker !== session.sessionMarker) {
      throw new BadRequestException('Your session changed. Reload before sending.');
    }
    const parsedId = z.uuid().safeParse(requestId);
    if (!parsedId.success) throw new BadRequestException('A valid request ID is required.');
    return withClientDisconnect$(res, (signal) =>
      this.assistant.ask(session, input, parsedId.data, signal),
    );
  }
}
