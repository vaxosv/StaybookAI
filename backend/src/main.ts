import 'reflect-metadata';
import './assistant/model/tracing';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { concatMap, defer, tap } from 'rxjs';
import { AppModule } from './app.module';
import { configureApp } from './common/http/configure-app';
import { AppConfigService } from './config/app-config.service';
import { PostgresSessionStore } from './auth/postgres-session-store';
import session from 'express-session';

const port = Number(process.env.PORT || 3000);

// The process entry point owns the single bootstrap subscription.
defer(() => NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false }))
  .pipe(
    tap((app) => {
      const config = app.get(AppConfigService);
      config.assertStartup();
      if (config.maintenance) {
        app.use('/api', (_request: unknown, response: import('express').Response) => {
          response.status(503).json({ message: 'Staybook is temporarily unavailable during a data migration.' });
        });
      }
      const secret = config.sessionSecret;
      app.set('trust proxy', 1);
      app.use(session({
        name: 'staybook_sid',
        secret,
        store: app.get(PostgresSessionStore),
        resave: false,
        saveUninitialized: false,
        proxy: true,
        cookie: { httpOnly: true, secure: !config.local, sameSite: 'lax', maxAge: 60 * 60 * 1000 },
      }));
      configureApp(app, config);
      app.enableShutdownHooks();
    }),
    concatMap((app) => defer(() => {
      const config = app.get(AppConfigService);
      return app.listen(config.port, config.host);
    })),
  )
  .subscribe({
    next: () => console.log('Staybook API listening on port ' + port + '/api'),
    error: (error) => {
      console.error('Staybook API failed to start.', error);
      process.exitCode = 1;
    },
  });
