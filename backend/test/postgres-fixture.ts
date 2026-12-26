import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { DataType, newDb } from 'pg-mem';

// SQL emulator for repository tests; production features still need real PostgreSQL validation.
export function testPool(): Pool {
  const db = newDb();
  db.public.registerFunction({ name: 'trim', args: [DataType.text], returns: DataType.text, implementation: (value: string) => value.trim() });
  db.public.registerFunction({ name: 'length', args: [DataType.text], returns: DataType.integer, implementation: (value: string) => value.length });
  const schema = readFileSync(resolve(__dirname, '../../migrations/20261220134612_create_staybook_tables.sql'), 'utf8');
  db.public.none(schema.split('CREATE TABLE public.staybook_sessions')[0]);
  const paypal = readFileSync(resolve(__dirname, '../../migrations/20261226120000_paypal_sandbox_orders.sql'), 'utf8');
  db.public.none(paypal.split('ALTER TABLE')[0]);
  const paypalEnvironment = readFileSync(resolve(__dirname, '../../migrations/20261226140000_paypal_order_environment.sql'), 'utf8');
  db.public.none(paypalEnvironment);
  const emailVerification = readFileSync(resolve(__dirname, '../../migrations/20261227120000_user_email_verification.sql'), 'utf8');
  db.public.none(emailVerification.replace(/ALTER TABLE public\.staybook_email_verifications ENABLE ROW LEVEL SECURITY;/g, ''));
  const pg = db.adapters.createPg();
  return new pg.Pool() as unknown as Pool;
}
