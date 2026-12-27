import { Injectable } from '@nestjs/common';
import session, { SessionData } from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { Pool, PoolClient } from 'pg';
import type { Session as StaybookSession } from './session.types';

const PgSession = connectPgSimple(session);

/** Prevent a stale in-flight response from recreating a signed-out session. */
@Injectable()
export class PostgresSessionStore extends PgSession {
  constructor(private readonly database: Pool) {
    super({ pool: database, tableName: 'staybook_sessions', createTableIfMissing: false, pruneSessionInterval: 900 });
  }

  private async withLock(sid: string, action: (client: PoolClient) => Promise<void>) {
    const client = await this.database.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [sid]);
      await action(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  override set(sid: string, value: SessionData, callback?: (error?: unknown) => void) {
    const expires = value.cookie.expires ? new Date(value.cookie.expires) : new Date(Date.now() + 3_600_000);
    const staybook = (value as SessionData & { staybook?: StaybookSession }).staybook;
    this.withLock(sid, async (client) => {
      if (expires.getTime() <= Date.now() || (staybook && staybook.expires <= Date.now())) return;
      await client.query(`INSERT INTO staybook_sessions(sid,sess,expire)
        SELECT $1::varchar,$2::json,$3::timestamptz WHERE NOT EXISTS (SELECT 1 FROM staybook_revoked_sessions WHERE sid=$1::varchar)
        ON CONFLICT(sid) DO UPDATE SET sess=EXCLUDED.sess,expire=EXCLUDED.expire`, [sid, JSON.stringify(value), expires]);
    }).then(() => callback?.(), error => callback?.(error));
  }

  override destroy(sid: string, callback?: (error?: unknown) => void) {
    this.withLock(sid, async (client) => {
      await client.query("INSERT INTO staybook_revoked_sessions(sid,expires) VALUES($1,now()+interval '2 hours') ON CONFLICT(sid) DO UPDATE SET expires=EXCLUDED.expires", [sid]);
      await client.query('DELETE FROM staybook_sessions WHERE sid=$1', [sid]);
      await client.query('DELETE FROM staybook_revoked_sessions WHERE expires<now()');
    }).then(() => callback?.(), error => callback?.(error));
  }
}
