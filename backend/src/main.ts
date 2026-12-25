import 'reflect-metadata';
import './ai/tracing';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { concatMap, defer, tap } from 'rxjs';
import { AppModule } from './app.module';
import { configure } from './http/configure';
import { local, port } from './config';
import session from 'express-session';
import { PostgresSessionStore } from './auth/postgres-session-store';
import { Pool } from 'pg';
import { POSTGRES } from './database/database-token';

// The process entry point owns the single bootstrap subscription.
defer(() => NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false }))
  .pipe(
    tap((app) => {
      if (process.env.STAYBOOK_MAINTENANCE === 'true') {
        app.use('/api', (_request: unknown, response: import('express').Response) => {
          response.status(503).json({ message: 'Staybook is temporarily unavailable during a data migration.' });
        });
      }
      const secret = process.env.SESSION_SECRET;
      if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters');
      const pool = app.get<Pool>(POSTGRES);
      app.set('trust proxy', 1);
      app.use(session({
        name: 'staybook_sid',
        secret,
        store: new PostgresSessionStore(pool),
        resave: false,
        saveUninitialized: false,
        proxy: true,
        cookie: { httpOnly: true, secure: !local, sameSite: 'lax', maxAge: 60 * 60 * 1000 },
      }));
      configure(app);
      app.enableShutdownHooks();
    }),
    concatMap((app) => defer(() => app.listen(port, process.env.HOST || '127.0.0.1'))),
  )
  .subscribe({
    next: () => console.log('Staybook API listening on port ' + port + '/api'),
    error: (error) => {
      console.error('Staybook API failed to start.', error);
      process.exitCode = 1;
    },
  });
