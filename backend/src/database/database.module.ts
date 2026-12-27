import { Global, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { Pool } from 'pg';
import { createPostgresPool } from './postgres';
import { HealthController } from './health.controller';
import { DATABASE_POOL } from './database.constants';

@Global()
@Module({
  controllers: [HealthController],
  providers: [{ provide: DATABASE_POOL, useFactory: createPostgresPool }],
  exports: [DATABASE_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async onModuleDestroy() {
    await this.pool.end();
  }
}
