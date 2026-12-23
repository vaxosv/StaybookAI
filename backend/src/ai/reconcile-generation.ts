import { Pool } from 'pg';
import { z } from 'zod';

export interface PendingGeneration {
  id: string;
  provider_generation_id: string;
}

const responseSchema = z.object({ data: z.object({ total_cost: z.number().finite().nonnegative() }) });

/** Fetch and record one known generation's cost. Returns false when no cost is available. */
export async function reconcileGeneration(pool: Pool, key: string, row: PendingGeneration): Promise<boolean> {
  const url = new URL('https://openrouter.ai/api/v1/generation');
  url.searchParams.set('id', row.provider_generation_id);
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return false;
  const result = responseSchema.safeParse(await response.json());
  if (!result.success) return false;

  const cost = result.data.data.total_cost;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('staybook-ai-usage',0))");
    if (cost > 0) await client.query('UPDATE staybook_ai_control SET enabled=false WHERE id=true');
    await client.query('UPDATE staybook_ai_generations SET cost=COALESCE(cost,$2),updated_at=now() WHERE id=$1', [row.id, String(cost)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return true;
}
