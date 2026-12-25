import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

export interface UsageLimits {
  ownerDaily: number;
  subscriberDaily: number;
  globalDaily: number;
  globalMinute: number;
}

export interface GenerationUsage {
  actualModel?: string;
  providerId?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cost?: string;
  errorCategory?: string;
}

/** Usage reservations serialize across API instances using a transaction-scoped lock. */
export const ownerDailyLimit = Number(process.env.AI_OWNER_DAILY_LIMIT || 10);
export const subscriberDailyLimit = Number(process.env.AI_SUBSCRIBER_DAILY_LIMIT || 1000);
export const globalDailyLimit = Number(process.env.AI_GLOBAL_DAILY_LIMIT || 10000);
export const globalMinuteLimit = Number(process.env.AI_GLOBAL_MINUTE_LIMIT || 10);
const activeSubscriptionSql = "SELECT EXISTS(SELECT 1 FROM staybook_subscriptions WHERE user_id=$1 AND plan <> 'free' AND status='active' AND period_end IS NOT NULL AND period_end > $2) AS subscribed";

export class UsageStore {
  constructor(private readonly pool: Pool) {}

  async reserve(ownerId: string, idempotencyKey: string, model: string, limits: UsageLimits) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('staybook-ai-usage',0))");
      const gate = await client.query<{ enabled: boolean }>('SELECT enabled FROM staybook_ai_control WHERE id=true');
      if (!gate.rows[0]?.enabled) throw new ServiceUnavailableException('The AI assistant is temporarily unavailable.');
      await client.query("UPDATE staybook_ai_requests SET status='unknown',updated_at=now() WHERE status IN ('reserved','sent') AND updated_at < now() - interval '5 minutes'");
      await client.query("UPDATE staybook_ai_generations SET status='unknown',updated_at=now() WHERE status IN ('reserved','sent') AND updated_at < now() - interval '5 minutes'");
      const existing = await client.query('SELECT id FROM staybook_ai_requests WHERE owner_id=$1 AND idempotency_key=$2', [ownerId, idempotencyKey]);
      if (existing.rowCount) throw new ConflictException('This message was already submitted. Edit it before trying again.');
      const superuser = await client.query<{ admin: boolean }>(
        'SELECT EXISTS(SELECT 1 FROM staybook_superusers WHERE user_id=$1) AS admin',
        [ownerId],
      );
      const unlimited = Boolean(superuser.rows[0]?.admin);
      const subscription = await client.query<{ subscribed: boolean }>(activeSubscriptionSql, [ownerId, Date.now()]);
      const ownerDaily = subscription.rows[0]?.subscribed ? limits.subscriberDaily : limits.ownerDaily;
      const counts = await client.query<{ owner_count: string; global_count: string; minute_count: string }>(`
        SELECT count(*) FILTER (WHERE r.owner_id=$1 AND NOT r.owner_quota_exempt AND r.created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS owner_count,
          count(*) FILTER (WHERE r.created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AND NOT EXISTS (SELECT 1 FROM staybook_superusers su WHERE su.user_id = r.owner_id)) AS global_count,
          count(*) FILTER (WHERE r.created_at > now() - interval '1 minute' AND NOT EXISTS (SELECT 1 FROM staybook_superusers su WHERE su.user_id = r.owner_id)) AS minute_count
        FROM staybook_ai_requests r`, [ownerId]);
      const count = counts.rows[0];
      if (!unlimited && (Number(count.owner_count) >= ownerDaily || Number(count.global_count) >= limits.globalDaily || Number(count.minute_count) >= limits.globalMinute))
        throw new ServiceUnavailableException('The AI usage limit has been reached. Please try again later.');
      const requestId = randomUUID();
      const generationId = randomUUID();
      await client.query("INSERT INTO staybook_ai_requests(id,owner_id,idempotency_key,status) VALUES($1,$2,$3,'reserved')", [requestId, ownerId, idempotencyKey]);
      await client.query("INSERT INTO staybook_ai_generations(id,request_id,owner_id,requested_model,status) VALUES($1,$2,$3,$4,'reserved')", [generationId, requestId, ownerId, model]);
      await client.query('COMMIT');
      return { requestId, generationId };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async sent(requestId: string, generationId: string) {
    const result = await this.pool.query(`WITH request AS (
      UPDATE staybook_ai_requests SET status='sent',updated_at=now() WHERE id=$1 AND status='reserved' RETURNING id
    ) UPDATE staybook_ai_generations SET status='sent',updated_at=now() WHERE id=$2 AND request_id IN (SELECT id FROM request) RETURNING id`, [requestId, generationId]);
    if (!result.rowCount) throw new ConflictException('AI request is no longer available.');
  }

  async finish(requestId: string, generationId: string, status: 'succeeded' | 'failed' | 'canceled' | 'unknown', usage?: GenerationUsage) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('staybook-ai-usage',0))");
      if (usage?.cost !== undefined && Number(usage.cost) > 0) await client.query('UPDATE staybook_ai_control SET enabled=false WHERE id=true');
      const update = await client.query(`UPDATE staybook_ai_generations SET status=$3,actual_model=$4,provider_generation_id=$5,input_tokens=$6,output_tokens=$7,total_tokens=$8,cost=$9,error_category=$10,updated_at=now()
        WHERE id=$2 AND request_id=$1 AND status IN ('reserved','sent') RETURNING id`, [requestId, generationId, status, usage?.actualModel ?? null, usage?.providerId ?? null, usage?.inputTokens ?? null, usage?.outputTokens ?? null, usage?.totalTokens ?? null, usage?.cost ?? null, usage?.errorCategory ?? null]);
      if (update.rowCount) await client.query('UPDATE staybook_ai_requests SET status=$2,updated_at=now() WHERE id=$1', [requestId, status]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }

  async isSuperuser(ownerId: string) {
    const result = await this.pool.query<{ admin: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM staybook_superusers WHERE user_id=$1) AS admin',
      [ownerId],
    );
    return Boolean(result.rows[0]?.admin);
  }

  async isSubscribed(ownerId: string) {
    const result = await this.pool.query<{ subscribed: boolean }>(activeSubscriptionSql, [ownerId, Date.now()]);
    return Boolean(result.rows[0]?.subscribed);
  }

  async current(ownerId: string) {
    const result = await this.pool.query<{ used: string }>(`SELECT count(*) AS used FROM staybook_ai_requests WHERE owner_id=$1 AND NOT owner_quota_exempt AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`, [ownerId]);
    return Number(result.rows[0].used);
  }
}
