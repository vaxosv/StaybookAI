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
  // pg-mem cannot parse RLS statements; the MCP migration's tables and index still apply.
  const mcp = readFileSync(resolve(__dirname, '../../migrations/20261224190000_mcp.sql'), 'utf8');
  db.public.none(mcp.split('\n').filter(line => !line.includes('ROW LEVEL SECURITY')).join('\n'));
  const pg = db.adapters.createPg();
  return new pg.Pool() as unknown as Pool;
}
