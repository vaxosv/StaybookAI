import { createDatabaseConnector } from '@aws-amplifygen3/db-js';
import { Pool, types } from 'pg';

// A PostgreSQL DATE has no timezone; preserve it as its original YYYY-MM-DD text.
types.setTypeParser(1082, (value) => value);

// Amplify supplies branch connection details at runtime. The connector refreshes
// the short-lived sign-in token whenever a new pool connection needs one.
export async function createPostgresPool(): Promise<Pool> {
  const connector = createDatabaseConnector();
  return new Pool(await connector.pgConfig());
}
