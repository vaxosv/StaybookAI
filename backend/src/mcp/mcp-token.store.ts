import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { withTransaction } from '../database/transaction';

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** Stores only token hashes. Issuing a token revokes the owner's previous one. */
export class McpTokenStore {
  constructor(private readonly pool: Pool) {}

  async issue(owner: string) {
    const token = 'stay_mcp_' + randomBytes(32).toString('base64url');
    await withTransaction(this.pool, async client => {
      await client.query('UPDATE staybook_mcp_connections SET revoked_at=now() WHERE owner_id=$1 AND revoked_at IS NULL', [owner]);
      await client.query('INSERT INTO staybook_mcp_connections(connection_id, owner_id, token_hash) VALUES($1,$2,$3)', [randomUUID(), owner, hashToken(token)]);
    });
    return token;
  }

  async status(owner: string) {
    const result = await this.pool.query('SELECT created_at AS "createdAt" FROM staybook_mcp_connections WHERE owner_id=$1 AND revoked_at IS NULL LIMIT 1', [owner]);
    if (!result.rowCount) return { connected: false, createdAt: null };
    const createdAt = result.rows[0].createdAt;
    return { connected: true, createdAt: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt) };
  }

  async resolve(token: string) {
    const result = await this.pool.query('SELECT owner_id AS "ownerId" FROM staybook_mcp_connections WHERE token_hash=$1 AND revoked_at IS NULL', [hashToken(token)]);
    return result.rowCount ? String(result.rows[0].ownerId) : undefined;
  }
}
