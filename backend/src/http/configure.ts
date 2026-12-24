import type { NestExpressApplication } from '@nestjs/platform-express';
import { Request, Response, NextFunction, json } from 'express';
import { origin, local, port } from '../config';

const localHosts = new Set([new URL(origin).host, '127.0.0.1:' + port, 'localhost:' + port]);
const mcpEndpoint = /^\/api\/mcp\/?$/;

function checkRequest(request: Request, response: Response, next: NextFunction) {
  response.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  if (local && !localHosts.has(request.headers.host ?? '')) return response.sendStatus(403);
  if (request.method !== 'POST') return next();
  // MCP clients are not browsers and send Bearer tokens instead; only this exact path is exempt.
  if (!mcpEndpoint.test(request.path) && (request.headers.origin !== origin || request.headers['x-staybook'] !== '1')) {
    return response.status(403).json({ message: 'Invalid request origin.' });
  }
  if (!request.is('application/json')) {
    return response.status(415).json({ message: 'Only JSON is accepted.' });
  }
  return next();
}

function invalidBody(_error: unknown, _request: Request, response: Response, _next: NextFunction) {
  response.status(400).json({ message: 'Invalid or oversized request.' });
}

export function configure(app: NestExpressApplication) {
  app.setGlobalPrefix('api');
  app.disable('x-powered-by');
  app.use(checkRequest);
  app.use(json({ limit: '48kb', strict: true }));
  app.use(invalidBody);
  return app;
}
