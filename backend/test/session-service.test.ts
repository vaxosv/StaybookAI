import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionService } from '../src/auth/session.service';
import type { Request } from 'express';

test('sessions start, require and log out through the express session', async () => {
  const sessions = new SessionService();
  let regenerated = false;
  let destroyed = false;
  const data = {
    regenerate(callback: (error?: Error) => void) { regenerated = true; callback(); },
    destroy(callback: (error?: Error) => void) { destroyed = true; delete (this as { staybook?: unknown }).staybook; callback(); },
  };
  const request = { session: data } as unknown as Request;
  const session = await sessions.start(request, { id: 'google:user', name: 'First' });
  assert.equal(regenerated, true);
  assert.equal(session.user.id, 'google:user');
  assert.equal(session.user.name, 'First');
  assert.ok(session.sessionMarker);
  assert.equal(sessions.require(request), session);
  await sessions.logout(request);
  assert.equal(destroyed, true);
  assert.equal(sessions.lookup(request), undefined);
});

test('legacy provider credentials are removed from restored sessions', async () => {
  const sessions = new SessionService();
  const legacy = { user: { id: 'google:owner', name: 'Owner' }, expires: Date.now() + 60000, connection: { key: 'old-private-key' }, pending: { state: 'old' } };
  const request = { session: { staybook: legacy }, sessionID: 'test' } as unknown as Request;
  const restored = sessions.lookup(request);
  assert.ok(restored?.sessionMarker);
  assert.equal('connection' in legacy, false);
  assert.equal('pending' in legacy, false);
  assert.doesNotMatch(JSON.stringify(restored), /old-private-key/);
});
