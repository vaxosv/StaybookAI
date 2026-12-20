import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../src/auth/store';
import { SessionService } from '../src/auth/session.service';
import type { Request, Response } from 'express';

test('Google users and plans survive reopening the database, while sessions do not', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'staybook-store-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'accounts.sqlite');
  const legacy = new DatabaseSync(path);
  legacy.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, last_login INTEGER NOT NULL);
    INSERT INTO users VALUES ('google:existing','Existing', 42), ('local','Local guest', 41);
  `);
  legacy.close();

  const store = new Store(path);
  const sessions = new SessionService(store);
  const request = { headers: { cookie: '' } } as Request;
  const response = {
    setHeader(_key: string, value: string) {
      request.headers.cookie = value.split(';')[0];
    },
  } as Response;
  const free = { plan: 'free', status: 'active', periodEnd: null };
  const paid = { plan: 'business', status: 'canceled', periodEnd: 1893456000000 } as const;
  try {
    assert.deepEqual(store.subscription('google:existing'), free);
    assert.equal(store.subscription('local'), null);
    assert.throws(() => store.updateSubscription('local', paid));
    const session = sessions.create(request, response, 'google:new', 'First');
    assert.deepEqual(sessions.describe(session).subscription, free);
    store.updateSubscription('google:new', paid);
    assert.deepEqual(sessions.describe(sessions.require(request)).subscription, paid);
    assert.deepEqual(store.subscription('google:existing'), free);
    assert.equal(sessions.describe().subscription, null);
  } finally {
    sessions.onModuleDestroy();
    store.onModuleDestroy();
  }

  const reopened = new Store(path);
  const restarted = new SessionService(reopened);
  try {
    assert.equal(restarted.lookup(request), undefined);
    assert.deepEqual(reopened.subscription('google:new'), paid);
    const session = restarted.create(request, response, 'google:new', 'New name');
    assert.deepEqual(restarted.describe(session).subscription, paid);
    restarted.logout(request, response);
    assert.deepEqual(reopened.subscription('google:new'), paid);
  } finally {
    restarted.onModuleDestroy();
    reopened.onModuleDestroy();
  }
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(db.prepare("SELECT name FROM users WHERE id='google:new'").get()?.name, 'New name');
    assert.equal(db.prepare('SELECT count(*) AS n FROM subscriptions').get()?.n, 2);
  } finally {
    db.close();
  }
});
