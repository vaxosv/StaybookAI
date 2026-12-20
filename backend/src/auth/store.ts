import { OnModuleDestroy } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { z } from 'zod';

const subscriptionSchema = z.object({
  plan: z.string().trim().min(1),
  status: z.enum(['active', 'past_due', 'canceled', 'expired']),
  periodEnd: z.number().int().nullable(),
});
export type Subscription = z.infer<typeof subscriptionSchema>;

export class Store implements OnModuleDestroy {
  private readonly db: DatabaseSync;
  constructor(database: string) {
    if (database !== ':memory:') mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(database);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, last_login INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS subscriptions (
        user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan TEXT NOT NULL DEFAULT 'free' CHECK (length(trim(plan)) > 0),
        status TEXT NOT NULL DEFAULT 'active'
          CHECK (status IN ('active', 'past_due', 'canceled', 'expired')),
        period_end INTEGER,
        updated_at INTEGER NOT NULL
      ) STRICT;
      INSERT INTO subscriptions (user_id, updated_at)
        SELECT id, last_login FROM users WHERE id GLOB 'google:*'
        ON CONFLICT(user_id) DO NOTHING;
      CREATE TABLE IF NOT EXISTS settings (
        name TEXT PRIMARY KEY, value TEXT NOT NULL
      );
    `);
  }

  login(id: string, name: string) {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `
        INSERT INTO users (id, name, last_login) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name, last_login=excluded.last_login
      `,
        )
        .run(id, name, now);
      // Sign-in must never reset an existing subscription, including a cancellation.
      if (id.startsWith('google:')) {
        this.db
          .prepare(
            `
          INSERT INTO subscriptions (user_id, updated_at) VALUES (?, ?)
          ON CONFLICT(user_id) DO NOTHING
        `,
          )
          .run(id, now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  subscription(userId: string): Subscription | null {
    const row = this.db
      .prepare('SELECT plan, status, period_end AS periodEnd FROM subscriptions WHERE user_id = ?')
      .get(userId);
    return row ? subscriptionSchema.parse(row) : null;
  }

  // Server-side only. Clients cannot set their own plan or payment status.
  updateSubscription(userId: string, subscription: Subscription) {
    const { plan, status, periodEnd } = subscriptionSchema.parse(subscription);
    const result = this.db
      .prepare(
        `
      UPDATE subscriptions SET plan = ?, status = ?, period_end = ?, updated_at = ?
      WHERE user_id = ?
    `,
      )
      .run(plan, status, periodEnd, Date.now(), userId);
    if (!result.changes) throw new Error('Subscription not found');
  }

  get(name: string) {
    return this.db.prepare('SELECT value FROM settings WHERE name=?').get(name)?.value as
      | string
      | undefined;
  }

  put(name: string, value: string) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(name, value);
  }

  hostId() {
    if (!this.get('host')) this.put('host', 'urn:uuid:' + randomUUID());
    return this.get('host')!;
  }

  onModuleDestroy() {
    this.db.close();
  }
}
