import { ConflictException, Inject, Injectable, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { DATABASE_POOL } from '../database/database.constants';
import { createVerificationToken, hashVerificationToken } from '../email/verification-email';

export type EmailSender = (email: string, token: string) => Promise<unknown>;

const verificationLifetimeMs = 24 * 60 * 60 * 1000;
const verificationWindowMs = 24 * 60 * 60 * 1000;
const verificationCooldownMs = 60 * 1000;
const verificationDailyLimit = 5;

/** Server-side account storage: users and one-time email verification state. */
@Injectable()
export class PostgresAccountStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  private async transaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await action(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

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

  private async lockEmail(client: PoolClient, userId: string) {
    const result = await client.query<{ email: string | null; emailVerifiedAt: string | number | null }>(
      'SELECT email, email_verified_at AS "emailVerifiedAt" FROM staybook_users WHERE id=$1 FOR UPDATE',
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Account not found.');
    return { email: row.email ?? null, emailVerified: Boolean(row.email && row.emailVerifiedAt !== null) };
  }

  private async checkVerificationLimits(client: PoolClient, userId: string, now: number, cooldown: boolean) {
    const result = await client.query<{ count: number; latest: string | number | null }>(
      'SELECT count(*)::int AS count, max(created_at) AS latest FROM staybook_email_verifications WHERE user_id=$1 AND created_at > $2',
      [userId, now - verificationWindowMs],
    );
    const count = Number(result.rows[0]?.count ?? 0);
    if (count >= verificationDailyLimit) {
      throw new HttpException('Too many verification emails requested. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!cooldown) return;
    const latest = result.rows[0]?.latest;
    if (latest === null || latest === undefined) return;
    const waiting = verificationCooldownMs - (now - Number(latest));
    if (waiting > 0) {
      throw new HttpException(
        `Please wait ${Math.ceil(waiting / 1000)} seconds before requesting another email.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async issueVerification(client: PoolClient, userId: string, email: string, send: EmailSender, now: number) {
    const token = createVerificationToken();
    await send(email, token);
    await client.query('UPDATE staybook_email_verifications SET consumed_at=$1 WHERE user_id=$2 AND consumed_at IS NULL', [now, userId]);
    await client.query(
      'INSERT INTO staybook_email_verifications(token_hash,user_id,email,created_at,expires_at) VALUES($1,$2,$3,$4,$5)',
      [hashVerificationToken(token), userId, email, now, now + verificationLifetimeMs],
    );
  }

  async updateEmail(userId: string, email: string, send: EmailSender, now = Date.now()): Promise<{ linkSent: boolean }> {
    const address = email.trim().toLowerCase();
    return this.transaction(async (client) => {
      const current = await this.lockEmail(client, userId);
      const same = current.email === address;
      if (same && current.emailVerified) return { linkSent: false };
      await this.checkVerificationLimits(client, userId, now, same);
      await this.issueVerification(client, userId, address, send, now);
      if (!same) {
        await client.query('UPDATE staybook_users SET email=$1, email_verified_at=NULL WHERE id=$2', [address, userId]);
      }
      return { linkSent: true };
    });
  }

  async resendEmailVerification(userId: string, send: EmailSender, now = Date.now()): Promise<{ linkSent: true }> {
    return this.transaction(async (client) => {
      const current = await this.lockEmail(client, userId);
      if (!current.email) throw new ConflictException('Add an email address first.');
      if (current.emailVerified) throw new ConflictException('This email address is already verified.');
      await this.checkVerificationLimits(client, userId, now, true);
      await this.issueVerification(client, userId, current.email, send, now);
      return { linkSent: true as const };
    });
  }

  async verifyEmail(token: string, now = Date.now()): Promise<{ email: string; emailVerified: true } | null> {
    const hash = hashVerificationToken(token);
    return this.transaction(async (client) => {
      // Acquire locks in the same user -> verification order as save/resend to avoid deadlocks.
      const lookup = await client.query<{ user_id: string }>(
        'SELECT user_id FROM staybook_email_verifications WHERE token_hash=$1',
        [hash],
      );
      const userId = lookup.rows[0]?.user_id;
      if (!userId) return null;
      const user = await client.query<{ email: string | null }>(
        'SELECT email FROM staybook_users WHERE id=$1 FOR UPDATE',
        [userId],
      );
      if (!user.rowCount) return null;
      const verification = await client.query<{ user_id: string; email: string; expires_at: string | number; consumed_at: string | number | null }>(
        'SELECT user_id, email, expires_at, consumed_at FROM staybook_email_verifications WHERE token_hash=$1 FOR UPDATE',
        [hash],
      );
      const row = verification.rows[0];
      if (!row || row.user_id !== userId || row.consumed_at !== null || Number(row.expires_at) <= now) return null;
      if (user.rows[0].email !== row.email) return null;
      await client.query('UPDATE staybook_email_verifications SET consumed_at=$1 WHERE token_hash=$2', [now, hash]);
      await client.query('UPDATE staybook_users SET email_verified_at=$1 WHERE id=$2', [now, row.user_id]);
      return { email: row.email, emailVerified: true as const };
    });
  }
}
