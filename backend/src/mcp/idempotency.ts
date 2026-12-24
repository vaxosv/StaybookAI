import { ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { PostgresBookingStore } from '../booking/postgres-booking.store';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function hashArgs(args: unknown) {
  return createHash('sha256').update(canonical(args)).digest('hex');
}

/**
 * Runs a write at most once per (owner, tool, key). The key row and the write
 * share one transaction, so a rolled-back write also frees its key for retry.
 */
export async function runIdempotent<T>(
  store: PostgresBookingStore,
  owner: string,
  tool: string,
  key: string | undefined,
  args: unknown,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (!key) return store.inTransaction(work);
  const argsHash = hashArgs(args);
  return store.inTransaction(async client => {
    const inserted = await client.query(
      'INSERT INTO staybook_idempotency(owner_id, tool, idempotency_key, args_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING idempotency_key',
      [owner, tool, key, argsHash],
    );
    if (inserted.rowCount) {
      const result = await work(client);
      await client.query('UPDATE staybook_idempotency SET result=$4::jsonb WHERE owner_id=$1 AND tool=$2 AND idempotency_key=$3', [owner, tool, key, JSON.stringify(result)]);
      return result;
    }
    const prior = await client.query('SELECT args_hash AS "argsHash", result FROM staybook_idempotency WHERE owner_id=$1 AND tool=$2 AND idempotency_key=$3', [owner, tool, key]);
    const row = prior.rows[0];
    if (!row || row.argsHash !== argsHash || row.result === null) {
      throw new ConflictException('This idempotency key was already used for a different request.');
    }
    return row.result as T;
  });
}
