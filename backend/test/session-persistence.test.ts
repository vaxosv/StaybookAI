import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DataType, newDb } from 'pg-mem';
import type { Pool } from 'pg';
import type { SessionData } from 'express-session';
import { PostgresSessionStore } from '../src/auth/postgres-session-store';

test('a late request cannot recreate a signed-out session', async () => {
  const db = newDb();
  db.public.registerFunction({ name: 'hashtextextended', args: [DataType.text, DataType.bigint], returns: DataType.bigint, implementation: () => 1 });
  db.public.registerFunction({ name: 'pg_advisory_xact_lock', args: [DataType.bigint], returns: DataType.integer, implementation: () => 1 });
  db.public.none(`CREATE TABLE staybook_sessions(sid varchar PRIMARY KEY,sess json NOT NULL,expire timestamptz NOT NULL);
    CREATE TABLE staybook_revoked_sessions(sid varchar PRIMARY KEY,expires timestamptz NOT NULL);`);
  const pg = db.adapters.createPg();
  const pool = new pg.Pool() as unknown as Pool;
  const store = new PostgresSessionStore(pool);
  const data = { cookie: { expires: new Date(Date.now() + 60000) }, staybook: { user: { id: 'user', name: 'User' }, expires: Date.now() + 60000, calls: [] } } as unknown as SessionData;
  const set = () => new Promise<void>((resolve, reject) => store.set('sid', data, error => error ? reject(error) : resolve()));
  const destroy = () => new Promise<void>((resolve, reject) => store.destroy('sid', error => error ? reject(error) : resolve()));
  try {
    await set();
    assert.equal((await pool.query('SELECT count(*)::integer AS count FROM staybook_sessions')).rows[0].count, 1);
    await destroy();
    await set();
    assert.equal((await pool.query('SELECT count(*)::integer AS count FROM staybook_sessions')).rows[0].count, 0);
  } finally { store.close(); await pool.end(); }
});
