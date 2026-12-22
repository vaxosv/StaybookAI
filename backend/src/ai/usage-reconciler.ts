import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import { z } from 'zod';
import { POSTGRES } from '../database/database-token';

const responseSchema = z.object({ data: z.object({ total_cost: z.number().nonnegative() }) });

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
      const work = await this.pool.query<{ id: string; provider_generation_id: string }>(`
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
          const url = new URL('https://openrouter.ai/api/v1/generation');
          url.searchParams.set('id', row.provider_generation_id);
          const response = await fetch(url, { headers: { Authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY }, redirect: 'error', signal: AbortSignal.timeout(10000) });
          if (!response.ok) continue;
          const result = responseSchema.safeParse(await response.json());
          if (!result.success) continue;
          const client = await this.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtextextended('staybook-ai-usage',0))");
            if (result.data.data.total_cost > 0) await client.query('UPDATE staybook_ai_control SET enabled=false WHERE id=true');
            await client.query('UPDATE staybook_ai_generations SET cost=COALESCE(cost,$2),updated_at=now() WHERE id=$1', [row.id, String(result.data.data.total_cost)]);
            await client.query('COMMIT');
          } catch (error) { await client.query('ROLLBACK'); throw error; }
          finally { client.release(); }
        } catch { /* Retry after the persisted backoff. No provider details are logged. */ }
      }
    } catch { /* The next tick retries unavailable database work. */ }
    finally { this.running = false; }
  }
}
