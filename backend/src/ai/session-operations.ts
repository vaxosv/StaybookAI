import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

/** A short lease prevents two API instances from charging the same session concurrently. */
export class SessionOperations {
  constructor(private readonly pool: Pool) {}

  async acquire(sid: string, connectionId: string) {
    const now = Date.now();
    const lease = randomUUID();
    const result = await this.pool.query(`
      INSERT INTO staybook_analysis_locks(sid,lease,until_ms,starts)
      SELECT $1::varchar,$2,$3::bigint,ARRAY[$4::bigint]
      WHERE EXISTS(SELECT 1 FROM staybook_sessions WHERE sid=$1::varchar AND expire>now()
        AND sess->'staybook'->'connection'->>'id'=$6)
      ON CONFLICT(sid) DO UPDATE SET lease=$2,until_ms=$3,
        starts=ARRAY(SELECT value FROM unnest(staybook_analysis_locks.starts) value WHERE value>$5::bigint) || $4::bigint
      WHERE staybook_analysis_locks.until_ms<$4::bigint
        AND cardinality(ARRAY(SELECT value FROM unnest(staybook_analysis_locks.starts) value WHERE value>$5::bigint))<12
      RETURNING sid`, [sid, lease, now + 120_000, now, now - 60_000, connectionId]);
    if (!result.rowCount) throw new ConflictException('The session ended, an analysis is running, or the rate limit was reached.');
    return lease;
  }

  async active(sid: string, connectionId: string, lease: string) {
    const result = await this.pool.query(`SELECT 1 FROM staybook_sessions s JOIN staybook_analysis_locks l ON l.sid=s.sid
      WHERE s.sid=$1 AND s.expire>now() AND s.sess->'staybook'->'connection'->>'id'=$2 AND l.lease=$3`, [sid, connectionId, lease]);
    return !!result.rowCount;
  }

  async release(sid: string, lease: string) {
    await this.pool.query('UPDATE staybook_analysis_locks SET lease=NULL,until_ms=0 WHERE sid=$1 AND lease=$2', [sid, lease]);
  }
}
