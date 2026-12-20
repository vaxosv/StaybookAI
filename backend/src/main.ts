import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { concatMap, defer, tap } from 'rxjs';
import { AppModule } from './app.module';
import { configure } from './http/configure';
import { port } from './config';

// The process entry point owns the single bootstrap subscription.
defer(() => NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false }))
  .pipe(
    tap((app) => {
      configure(app);
      app.enableShutdownHooks();
    }),
    concatMap((app) => defer(() => app.listen(port, '127.0.0.1'))),
  )
  .subscribe({
    next: () => console.log('Staybook API listening on http://127.0.0.1:' + port + '/api'),
    error: (error) => {
      console.error('Staybook API failed to start.', error);
      process.exitCode = 1;
    },
  });
