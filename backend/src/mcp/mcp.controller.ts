import { Controller, Delete, Get, Inject, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { BOOKING_STORE } from '../booking/booking-token';
import type { PostgresBookingStore } from '../booking/postgres-booking.store';
import { McpTokenStore } from './mcp-token.store';
import { createOwnerServer } from './mcp.server';

/** Bearer-token only. Browser session cookies are never read here. */
@Controller('mcp')
export class McpController {
  constructor(
    private readonly tokens: McpTokenStore,
    @Inject(BOOKING_STORE) private readonly store: PostgresBookingStore,
  ) {}

  @Post() post(@Req() req: Request, @Res() res: Response) {
    return this.handle(req, res);
  }
  // Stateless mode has no session streams to get or delete.
  @Get() get(@Res() res: Response) {
    res.set('Allow', 'POST').sendStatus(405);
  }
  @Delete() delete(@Res() res: Response) {
    res.set('Allow', 'POST').sendStatus(405);
  }

  private async handle(req: Request, res: Response) {
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    const owner = match ? await this.tokens.resolve(match[1]) : undefined;
    if (!owner) {
      res.set('WWW-Authenticate', 'Bearer');
      res.status(401).json({ message: 'Invalid or missing connection token.' });
      return;
    }
    const server = createOwnerServer(this.store, owner);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}
