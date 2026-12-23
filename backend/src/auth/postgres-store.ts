import { Pool } from 'pg';
import { z } from 'zod';

const subscriptionSchema = z.object({
  plan: z.string().trim().min(1),
  status: z.enum(['active', 'past_due', 'canceled', 'expired']),
  periodEnd: z.number().int().nullable(),
});
type PostgresSubscription = z.infer<typeof subscriptionSchema>;

/** Server-side account storage. Subscription status is never accepted from clients. */
export class PostgresStore {
  constructor(private readonly pool: Pool) {}

  async login(id: string, name: string) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const now = Date.now();
      await client.query('INSERT INTO staybook_users(id,name,last_login) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,last_login=excluded.last_login', [id, name, now]);
      if (id.startsWith('google:')) await client.query('INSERT INTO staybook_subscriptions(user_id,updated_at) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING', [id, now]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async subscription(userId: string): Promise<PostgresSubscription | null> {
    const result = await this.pool.query('SELECT plan,status,period_end AS "periodEnd" FROM staybook_subscriptions WHERE user_id=$1', [userId]);
    if (!result.rowCount) return null;
    const row = result.rows[0];
    return subscriptionSchema.parse({ ...row, periodEnd: row.periodEnd === null ? null : Number(row.periodEnd) });
  }

  async updateSubscription(userId: string, value: PostgresSubscription) {
    const { plan, status, periodEnd } = subscriptionSchema.parse(value);
    const result = await this.pool.query('UPDATE staybook_subscriptions SET plan=$1,status=$2,period_end=$3,updated_at=$4 WHERE user_id=$5', [plan, status, periodEnd, Date.now(), userId]);
    if (!result.rowCount) throw new Error('Subscription not found');
  }
}
