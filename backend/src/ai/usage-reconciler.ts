import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import { POSTGRES } from '../database/database-token';
import { reconcileGeneration, type PendingGeneration } from './reconcile-generation';

/** Best-effort recovery for known generation IDs. Missing IDs remain unknown. */
@Injectable()
export class UsageReconciler implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(@Inject(POSTGRES) private readonly pool: Pool) {}

  onModuleInit() {
    if (!process.env.OPENROUTER_API_KEY) return;
    this.timer = setInterval(() => { void this.run(); }, 5 * 60_000);
    this.timer.unref();
    void this.run();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async run() {
    if (this.running || !process.env.OPENROUTER_API_KEY) return;
    this.running = true;
    try {
      // SKIP LOCKED allows several instances to claim different work safely.
      const work = await this.pool.query<PendingGeneration>(`
        WITH pending AS (
          SELECT id FROM staybook_ai_generations
          WHERE provider_generation_id IS NOT NULL AND cost IS NULL AND requested_model NOT LIKE 'groq:%'
            AND reconciliation_attempts < 5 AND reconcile_after <= now()
          ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED
        ) UPDATE staybook_ai_generations g
          SET reconciliation_attempts=g.reconciliation_attempts+1,
              reconcile_after=now() + (power(2,g.reconciliation_attempts)::int * interval '5 minutes')
          FROM pending WHERE g.id=pending.id RETURNING g.id,g.provider_generation_id`);
      for (const row of work.rows) {
        try {
          await reconcileGeneration(this.pool, process.env.OPENROUTER_API_KEY, row);
        } catch { /* Retry after the persisted backoff. No provider details are logged. */ }
      }
    } catch { /* The next tick retries unavailable database work. */ }
    finally { this.running = false; }
  }
}
