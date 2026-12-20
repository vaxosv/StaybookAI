import { Global, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { Pool } from 'pg';
import { createPostgresPool } from './postgres';
import { HealthController } from './health.controller';

import { POSTGRES } from './database-token';

@Global()
@Module({ controllers: [HealthController], providers: [{ provide: POSTGRES, useFactory: createPostgresPool }], exports: [POSTGRES] })
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(POSTGRES) private readonly pool: Pool) {}

  async onModuleDestroy() {
    await this.pool.end();
  }
}
