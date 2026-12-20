import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastValueFrom } from 'rxjs';
import { OAuthService } from '../src/auth/oauth.service';
import { ChatGptAuthService } from '../src/auth/providers/chatgpt.service';
import { ChatGptRegistrationService } from '../src/auth/providers/chatgpt-registration.service';
import { SessionService } from '../src/auth/session.service';
import { sha256 } from '../src/auth/tokens';
import type { ChatGptConnection, Session } from '../src/auth/session.types';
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
  const chatGpt = new ChatGptAuthService(new ChatGptRegistrationService(store));
  return { store, chatGpt, oauth: new OAuthService(chatGpt) };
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

test('refresh is lazy and updates credentials only after a validated response', async (t) => {
  const { store, chatGpt } = fixture();
  t.after(() => store.onModuleDestroy());
  const connection: ChatGptConnection = {
    id: 'account',
    provider: 'chatgpt',
    model: 'mock',
    key: 'old-key',
    refresh: 'refresh',
    client: 'client',
    expires: Date.now() - 1000,
  };
  const requests = t.mock.method(globalThis, 'fetch', async () => {
    return Response.json({
      access_token: 'new-key',
      refresh_token: 'rotated-refresh',
      scope: 'chatgpt.tokens.use.direct',
      expires_in: 3600,
    });
  });
  const refreshed$ = chatGpt.renew$(connection);
  assert.equal(requests.mock.callCount(), 0);
  assert.equal(connection.key, 'old-key');
  await lastValueFrom(refreshed$);
  assert.equal(connection.key, 'new-key');
  assert.equal(connection.refresh, 'rotated-refresh');
  assert.ok(connection.expires > Date.now());
  await lastValueFrom(chatGpt.renew$(connection));
  assert.equal(requests.mock.callCount(), 1);
});

test('a refresh permission failure preserves credentials and never retries', async (t) => {
  const { store, chatGpt } = fixture();
  t.after(() => store.onModuleDestroy());
  const connection: ChatGptConnection = {
    id: 'account',
    provider: 'chatgpt',
    model: 'mock',
    key: 'old-key',
    refresh: 'refresh',
    client: 'client',
    expires: Date.now() - 1000,
  };
  const requests = t.mock.method(globalThis, 'fetch', async () => {
    return Response.json({ access_token: 'forbidden-key', scope: 'profile', expires_in: 3600 });
  });
  await assert.rejects(lastValueFrom(chatGpt.renew$(connection)), /Reconnect/);
  assert.equal(connection.key, 'old-key');
  assert.equal(requests.mock.callCount(), 1);
});

test('remote revocation failure is handled without restoring local access', async (t) => {
  const { store, chatGpt } = fixture();
  t.after(() => store.onModuleDestroy());
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const removed: ChatGptConnection = {
    id: 'account',
    provider: 'chatgpt',
    model: 'mock',
    key: 'old-key',
    refresh: 'refresh',
    client: 'client',
    expires: Date.now() + 60_000,
  };
  assert.equal(await lastValueFrom(chatGpt.revoke$(removed)), undefined);
  assert.equal(requests.mock.callCount(), 1);
});

test('ChatGPT registers new authorizations with the Staybook name', async () => {
  const store = memoryStore();
  try {
    await store.put('client:user', 'previous-client');
    const registration = new ChatGptRegistrationService(store);
    const attempt = { state: 'state', nonce: 'nonce', verifier: 'verifier', provider: 'chatgpt' as const, redirect: 'http://127.0.0.1:3000/api/connect/loopback', expires: Date.now() + 60000 };
    const url = new URL(await registration.authorizationUrl(attempt, 'user'));
    assert.equal(url.searchParams.get('agent_name_hint'), 'Staybook');
    assert.notEqual(url.searchParams.get('client_id'), 'previous-client');
    await store.put('staybook-client:user', 'new-client');
    const next = new URL(await registration.authorizationUrl({ ...attempt }, 'user'));
    assert.equal(next.searchParams.get('client_id'), 'new-client');
  } finally { store.onModuleDestroy(); }
});
