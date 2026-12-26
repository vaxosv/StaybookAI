import { ConflictException, NotFoundException } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import type { PayPalAmount, PayPalMode } from './paypal';
import { isSubscriptionActive, subscriptionPeriodMs } from './subscription';

const subscriptionSchema = z.object({
  plan: z.string().trim().min(1),
  status: z.enum(['active', 'past_due', 'canceled', 'expired']),
  periodEnd: z.number().int().nullable(),
});
type PostgresSubscription = z.infer<typeof subscriptionSchema>;

/** Server-side account storage. Subscription status is never accepted from clients. */
export class PostgresStore {
  constructor(private readonly pool: Pool) {}

  async login(id: string, name: string, email?: string) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const now = Date.now();
      const address = email?.trim().toLowerCase() || null;
      await client.query(
        `INSERT INTO staybook_users(id,name,last_login,email,email_verified_at) VALUES($1,$2,$3,$4,$5)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name,
           last_login=excluded.last_login,
           email=CASE WHEN staybook_users.email IS NULL THEN excluded.email ELSE staybook_users.email END,
           email_verified_at=CASE WHEN staybook_users.email IS NULL THEN excluded.email_verified_at ELSE staybook_users.email_verified_at END`,
        [id, name, now, address, address ? now : null],
      );
      if (id.startsWith('google:')) await client.query('INSERT INTO staybook_subscriptions(user_id,updated_at) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING', [id, now]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async accountEmail(userId: string): Promise<{ email: string | null; emailVerified: boolean }> {
    const result = await this.pool.query<{ email: string | null; emailVerifiedAt: string | number | null }>(
      'SELECT email, email_verified_at AS "emailVerifiedAt" FROM staybook_users WHERE id=$1',
      [userId],
    );
    const row = result.rows[0];
    if (!row || !row.email) return { email: null, emailVerified: false };
    return { email: row.email, emailVerified: row.emailVerifiedAt !== null && row.emailVerifiedAt !== undefined };
  }

  async subscription(userId: string): Promise<PostgresSubscription | null> {
    const result = await this.pool.query('SELECT plan,status,period_end AS "periodEnd" FROM staybook_subscriptions WHERE user_id=$1', [userId]);
    if (!result.rowCount) return null;
    const row = result.rows[0];
    return subscriptionSchema.parse({ ...row, periodEnd: row.periodEnd === null ? null : Number(row.periodEnd) });
  }

  /** Starts a 30-day subscriber period; an already active period is returned unchanged. */
  async activateSubscription(userId: string, now = Date.now()): Promise<PostgresSubscription> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM staybook_users WHERE id=$1 FOR UPDATE', [userId]);
      const subscription = await this.activateWithClient(client, userId, now);
      await client.query('COMMIT');
      return subscription;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  private async activateWithClient(client: PoolClient, userId: string, now: number) {
    const existing = await client.query('SELECT plan,status,period_end AS "periodEnd" FROM staybook_subscriptions WHERE user_id=$1', [userId]);
    const row = existing.rows[0];
    if (row) {
      const current = subscriptionSchema.parse({ ...row, periodEnd: row.periodEnd === null ? null : Number(row.periodEnd) });
      if (isSubscriptionActive(current, now)) return current;
    }
    const subscription = { plan: 'subscriber', status: 'active' as const, periodEnd: now + subscriptionPeriodMs };
    await client.query(
      `INSERT INTO staybook_subscriptions(user_id,plan,status,period_end,updated_at)
       VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan,status=excluded.status,
         period_end=excluded.period_end,updated_at=excluded.updated_at`,
      [userId, subscription.plan, subscription.status, subscription.periodEnd, now],
    );
    return subscription;
  }

  async savePayPalOrder(userId: string, orderId: string, mode: PayPalMode, amount: PayPalAmount) {
    await this.pool.query(
      'INSERT INTO staybook_paypal_sandbox_orders(order_id,user_id,payment_mode,amount_value,currency_code) VALUES($1,$2,$3,$4,$5)',
      [orderId, userId, mode, amount.value, amount.currency_code],
    );
  }

  async completePayPalOrder(userId: string, orderId: string, mode: PayPalMode, capture: (amount: PayPalAmount) => Promise<string>) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize captures for this user, including checkout attempts in different tabs.
      await client.query('SELECT id FROM staybook_users WHERE id=$1 FOR UPDATE', [userId]);
      const order = await client.query<{ capture_id: string | null; amount_value: string; currency_code: string }>(
        'SELECT capture_id,amount_value,currency_code FROM staybook_paypal_sandbox_orders WHERE order_id=$1 AND user_id=$2 AND payment_mode=$3',
        [orderId, userId, mode],
      );
      if (!order.rowCount) throw new NotFoundException('This PayPal order was not found for your account.');
      const payment = order.rows[0];
      if (!payment.capture_id) {
        const existing = await client.query('SELECT plan,status,period_end AS "periodEnd" FROM staybook_subscriptions WHERE user_id=$1', [userId]);
        const row = existing.rows[0];
        if (row && isSubscriptionActive({ ...row, periodEnd: row.periodEnd === null ? null : Number(row.periodEnd) })) {
          throw new ConflictException('Your subscription is already active.');
        }
        const captureId = await capture({ value: payment.amount_value, currency_code: payment.currency_code });
        await client.query('UPDATE staybook_paypal_sandbox_orders SET capture_id=$1 WHERE order_id=$2', [captureId, orderId]);
        await this.activateWithClient(client, userId, Date.now());
      }
      await client.query('COMMIT');
      return { completed: true };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  /** Ends an active subscription immediately and returns the user to the free plan. */
  async deactivateSubscription(userId: string, now = Date.now()) {
    await this.pool.query('UPDATE staybook_subscriptions SET plan=$1,status=$2,period_end=$3,updated_at=$4 WHERE user_id=$5', ['free', 'active', null, now, userId]);
    return { plan: 'free' as const, status: 'active' as const, periodEnd: null };
  }

  async updateSubscription(userId: string, value: PostgresSubscription) {
    const { plan, status, periodEnd } = subscriptionSchema.parse(value);
    const result = await this.pool.query('UPDATE staybook_subscriptions SET plan=$1,status=$2,period_end=$3,updated_at=$4 WHERE user_id=$5', [plan, status, periodEnd, Date.now(), userId]);
    if (!result.rowCount) throw new Error('Subscription not found');
  }
}
