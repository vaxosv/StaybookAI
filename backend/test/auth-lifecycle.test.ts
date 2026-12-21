import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastValueFrom } from 'rxjs';
import { OAuthService } from '../src/auth/oauth.service';
import { SessionService } from '../src/auth/session.service';
import { sha256 } from '../src/auth/tokens';
import type { Session } from '../src/auth/session.types';
import type { PostgresStore } from '../src/auth/postgres-store';

function memoryStore() {
  const settings = new Map<string, string>();
  return {
    get: async (key: string) => settings.get(key),
    put: async (key: string, value: string) => { settings.set(key, value); },
    hostId: async () => 'urn:uuid:test',
    subscription: async () => null,
    onModuleDestroy: () => {},
  } as unknown as PostgresStore & { onModuleDestroy(): void };
}

function fixture() {
  const store = memoryStore();
  return { store, oauth: new OAuthService() };
}

test('OpenRouter PKCE state is per session and single use. Keys stay server-side', async (t) => {
  const { store, oauth } = fixture();
  t.after(() => store.onModuleDestroy());
  const session: Session = {
    user: { id: 'a', name: 'test' },
    expires: Date.now() + 60_000,
    calls: [],
  };
  const other: Session = {
    ...session,
    calls: [],
    connection: { id: 'other', provider: 'openrouter', model: 'mock', key: 'test-private' },
  };
  const url = new URL(await oauth.begin(session, 'openrouter'));
  const state = url.searchParams.get('state');
  assert.equal(
    url.searchParams.get('code_challenge'),
    sha256(session.pending!.verifier).digest('base64url'),
  );
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const exchange = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/auth/keys');
    assert.equal(JSON.parse(String(init.body)).code_verifier, session.pending?.verifier);
    return Response.json({ key: 'secret-key' });
  });
  await oauth.begin(other, 'openrouter');
  await assert.rejects(lastValueFrom(oauth.complete$(other, { state, code: 'stub' })));
  assert.equal(exchange.mock.callCount(), 0);
  await lastValueFrom(oauth.complete$(session, { state, code: 'stub' }));
  await assert.rejects(lastValueFrom(oauth.complete$(session, { state, code: 'stub' })));
  assert.equal(exchange.mock.callCount(), 1);
  const sessions = new SessionService(store);
  const publicSession = await sessions.describe(session);
  assert.equal(publicSession.connection?.provider, 'openrouter');
  assert.doesNotMatch(JSON.stringify(publicSession), /secret-key/);
  sessions.disconnect(session);
  assert.equal((await sessions.describe(session)).connection, null);
  assert.equal(other.connection?.provider, 'openrouter');
  assert.equal(other.connection.key, 'test-private');
});

test('OAuth exchange is lazy, consumes state once and discards a connection after logout', async (t) => {
  const { store, oauth } = fixture();
  t.after(() => store.onModuleDestroy());
  const session: Session = {
    user: { id: 'test', name: 'test' },
    expires: Date.now() + 60000,
    calls: [],
  };
  const state = new URL(await oauth.begin(session, 'openrouter')).searchParams.get('state');
  let respond!: (response: Response) => void;
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  const connection$ = oauth.complete$(session, { state, code: 'test' });
  assert.equal(session.pending?.state, state);
  assert.equal(fetch.mock.callCount(), 0);

  const result = lastValueFrom(connection$);
  assert.equal(session.pending?.state, '');
  await assert.rejects(lastValueFrom(connection$), /Invalid login state/);
  session.expires = 0;
  delete session.pending;
  respond(Response.json({ key: 'test-secret' }));
  await assert.rejects(result, /Expired sign-in/);
  assert.equal(session.connection, undefined);
  assert.equal(fetch.mock.callCount(), 1);
});


test('a session with a removed provider is cleared before it is exposed', async () => {
  const store = memoryStore();
  const sessions = new SessionService(store);
  const oldSession = {
    user: { id: 'a', name: 'Owner' }, expires: Date.now() + 60_000, calls: [],
    connection: { id: 'old', provider: 'chatgpt', model: 'old', key: 'private' },
  };
  const request = { sessionID: 'session', session: { staybook: oldSession } };
  const restored = sessions.lookup(request as never);
  assert.equal(restored?.connection, undefined);
  assert.equal((await sessions.describe(restored)).connection, null);
});
