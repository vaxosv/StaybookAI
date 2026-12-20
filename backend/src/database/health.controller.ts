import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Pool } from 'pg';
import { POSTGRES } from './database-token';

@Controller('health')
export class HealthController {
  constructor(@Inject(POSTGRES) private readonly pool: Pool) {}

  @Get()
  async health() {
    try {
      await this.pool.query('SELECT 1');
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
  }
}
