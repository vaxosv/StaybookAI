import { Controller, ForbiddenException, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SessionService } from '../auth/session.service';
import { McpTokenStore } from './mcp-token.store';

/** Browser-only token management. Requires a signed-in session and the session marker. */
@Controller('booking/mcp-token')
export class McpTokenController {
  constructor(
    private readonly sessions: SessionService,
    private readonly tokens: McpTokenStore,
  ) {}

  @Get() status(@Req() req: Request) {
    return this.tokens.status(this.sessions.require(req).user.id);
  }

  @Post() async issue(@Req() req: Request) {
    const session = this.sessions.require(req);
    if (req.headers['x-staybook-session'] !== session.sessionMarker) {
      throw new ForbiddenException('Your session changed. Reload and try again.');
    }
    return { token: await this.tokens.issue(session.user.id) };
  }
}
