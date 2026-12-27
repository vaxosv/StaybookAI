import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ConflictException, HttpException } from '@nestjs/common';
import { PostgresAccountStore } from '../src/account/postgres-account.store';
import { testPool } from './postgres-fixture';

const day = 24 * 60 * 60 * 1000;
const start = 1_800_000_000_000;

function captureTokens() {
  const sent: Array<{ to: string; token: string }> = [];
  return {
    sent,
    send: async (to: string, token: string) => {
      sent.push({ to, token });
    },
  };
}

function isRateLimit(error: unknown, pattern = /wait/i) {
  return error instanceof HttpException && error.getStatus() === 429 && pattern.test(error.message);
}

test('manually saved email is stored hashed and verifies once', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  const { sent, send } = captureTokens();
  assert.deepEqual(await store.updateEmail('local', 'Owner@Example.com', send, start), { linkSent: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'owner@example.com');
  assert.match(sent[0].token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(await store.accountEmail('local'), { email: 'owner@example.com', emailVerified: false });

  const rows = await pool.query(
    'SELECT token_hash, email, created_at, expires_at, consumed_at FROM staybook_email_verifications WHERE user_id=$1',
    ['local'],
  );
  assert.equal(rows.rowCount, 1);
  const row = rows.rows[0];
  assert.equal(row.token_hash, createHash('sha256').update(sent[0].token).digest('hex'));
  assert.notEqual(row.token_hash, sent[0].token);
  assert.equal(row.email, 'owner@example.com');
  assert.equal(Number(row.created_at), start);
  assert.equal(Number(row.expires_at), start + day);
  assert.equal(row.consumed_at, null);

  assert.deepEqual(await store.verifyEmail(sent[0].token, start + 1000), { email: 'owner@example.com', emailVerified: true });
  assert.deepEqual(await store.accountEmail('local'), { email: 'owner@example.com', emailVerified: true });
  assert.equal(await store.verifyEmail(sent[0].token, start + 2000), null);
});

test('expired and superseded verification links are rejected', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  await store.login('local:expired', 'Expired guest');
  const { sent, send } = captureTokens();
  await store.updateEmail('local', 'first@example.com', send, start);
  await store.updateEmail('local', 'second@example.com', send, start + 1);
  assert.equal(sent.length, 2);
  assert.equal(await store.verifyEmail(sent[0].token, start + 2), null);
  assert.deepEqual(await store.verifyEmail(sent[1].token, start + 2), { email: 'second@example.com', emailVerified: true });

  await store.updateEmail('local:expired', 'expired@example.com', send, start);
  assert.equal(await store.verifyEmail(sent[2].token, start + day), null);
  assert.deepEqual(await store.accountEmail('local:expired'), { email: 'expired@example.com', emailVerified: false });
});

test('resending enforces cooldown and invalidates the previous link', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  const { sent, send } = captureTokens();
  await assert.rejects(store.resendEmailVerification('local', send, start), (error: unknown) =>
    error instanceof ConflictException && /Add an email/.test(error.message),
  );
  await store.updateEmail('local', 'owner@example.com', send, start);
  await assert.rejects(store.resendEmailVerification('local', send, start + 59_999), (error: unknown) =>
    isRateLimit(error),
  );
  assert.deepEqual(await store.resendEmailVerification('local', send, start + 60_000), { linkSent: true });
  assert.equal(sent.length, 2);
  assert.equal(await store.verifyEmail(sent[0].token, start + 60_001), null);
  assert.deepEqual(await store.verifyEmail(sent[1].token, start + 60_001), { email: 'owner@example.com', emailVerified: true });
  await assert.rejects(store.resendEmailVerification('local', send, start + 120_000), (error: unknown) =>
    error instanceof ConflictException && /already verified/.test(error.message),
  );
});

test('same unverified address obeys cooldown while a corrected address saves immediately', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  const { sent, send } = captureTokens();
  await store.updateEmail('local', 'typo@example.com', send, start);
  await assert.rejects(store.updateEmail('local', 'TYPO@example.com', send, start + 1000), (error: unknown) =>
    isRateLimit(error),
  );
  assert.deepEqual(await store.updateEmail('local', 'fixed@example.com', send, start + 2000), { linkSent: true });
  assert.equal(sent.length, 2);
  assert.deepEqual(await store.verifyEmail(sent[1].token, start + 3000), { email: 'fixed@example.com', emailVerified: true });
  assert.equal(await store.verifyEmail(sent[0].token, start + 3000), null);
  assert.deepEqual(await store.updateEmail('local', 'fixed@example.com', send, start + 3000), { linkSent: false });
  assert.equal(sent.length, 2);
  assert.deepEqual(await store.accountEmail('local'), { email: 'fixed@example.com', emailVerified: true });
});

test('five sends per rolling day are allowed and the sixth is rejected', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  const { sent, send } = captureTokens();
  for (let index = 0; index < 5; index++) {
    await store.updateEmail('local', `owner${index}@example.com`, send, start + index * 1000);
  }
  assert.equal(sent.length, 5);
  await assert.rejects(store.updateEmail('local', 'owner5@example.com', send, start + 10_000), (error: unknown) =>
    isRateLimit(error, /Too many/),
  );
  assert.equal(sent.length, 5);
  assert.deepEqual(await store.accountEmail('local'), { email: 'owner4@example.com', emailVerified: false });
  assert.deepEqual(await store.updateEmail('local', 'owner5@example.com', send, start + day + 1), { linkSent: true });
});

test('a failed provider send rolls back email, token and limits', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('google:owner', 'Owner', 'old@example.com');
  const failing = async () => {
    throw new Error('Resend failed');
  };
  await assert.rejects(store.updateEmail('google:owner', 'new@example.com', failing, start), /Resend failed/);
  assert.deepEqual(await store.accountEmail('google:owner'), { email: 'old@example.com', emailVerified: true });
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM staybook_email_verifications')).rows[0].count, 0);

  const { sent, send } = captureTokens();
  await store.updateEmail('google:owner', 'new@example.com', send, start);
  assert.equal(sent.length, 1);
  await assert.rejects(store.resendEmailVerification('google:owner', failing, start + 60_000), /Resend failed/);
  assert.deepEqual(await store.verifyEmail(sent[0].token, start + 60_001), { email: 'new@example.com', emailVerified: true });
});

test('verification locks the user row before the verification row like save and resend', async (t) => {
  const pool = testPool();
  t.after(() => pool.end());
  const store = new PostgresAccountStore(pool);
  await store.login('local', 'Local guest');
  const { sent, send } = captureTokens();
  await store.updateEmail('local', 'owner@example.com', send, start);
  const statements: string[] = [];
  const originalConnect = pool.connect.bind(pool);
  (pool as unknown as { connect: () => Promise<import('pg').PoolClient> }).connect = async () => {
    const client = await originalConnect();
    const originalQuery = client.query.bind(client);
    (client as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
      statements.push(String(args[0]));
      return originalQuery(...(args as Parameters<typeof originalQuery>));
    };
    return client;
  };
  assert.deepEqual(await store.verifyEmail(sent[0].token, start + 1000), { email: 'owner@example.com', emailVerified: true });
  const userLock = statements.findIndex((sql) => /FROM staybook_users WHERE id=\$1 FOR UPDATE/.test(sql));
  const verificationLock = statements.findIndex((sql) => /FROM staybook_email_verifications WHERE token_hash=\$1 FOR UPDATE/.test(sql));
  assert.ok(userLock >= 0, `expected a user row lock: ${JSON.stringify(statements)}`);
  assert.ok(verificationLock > userLock, `expected the user lock before the verification lock: ${JSON.stringify(statements)}`);
});
