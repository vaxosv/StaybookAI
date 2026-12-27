import type { NestExpressApplication } from '@nestjs/platform-express';
import { Request, Response, NextFunction, json } from 'express';
import type { AppConfigService } from '../../config/app-config.service';

export function configureApp(
  app: NestExpressApplication,
  config: Pick<AppConfigService, 'origin' | 'local' | 'port'>,
) {
  const origin = config.origin;
  const local = config.local;
  const localHosts = new Set([new URL(origin).host, '127.0.0.1:' + config.port, 'localhost:' + config.port]);

  function checkRequest(request: Request, response: Response, next: NextFunction) {
    response.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    if (local && !localHosts.has(request.headers.host ?? '')) return response.sendStatus(403);
    if (request.method !== 'POST') return next();
    if (request.headers.origin !== origin || request.headers['x-staybook'] !== '1') {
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

  app.setGlobalPrefix('api');
  app.disable('x-powered-by');
  app.use(checkRequest);
  app.use(json({ limit: '48kb', strict: true }));
  app.use(invalidBody);
  return app;
}
