import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request, Response } from 'express';
import { randomToken, sha256 } from './tokens';
import { Session as StaybookSession, Connection } from './session.types';
import { openRouterModel, firebase, preview } from '../config';
import { ACCOUNT_STORE } from './store-token';
import type { PostgresStore } from './postgres-store';
import 'express-session';

declare module 'express-session' {
  interface SessionData { staybook?: StaybookSession }
}

const sessionLifetimeMs = 60 * 60 * 1000;
const localConnection = (): Connection => ({ id: randomToken(), provider: 'local', model: 'Local calculator' });

function managementUrl(connection: Connection): string | null {
  switch (connection.provider) {
    case 'openrouter': return 'https://openrouter.ai/keys/' + sha256(connection.key).digest('hex');
    case 'local': return null;
  }
}

@Injectable()
export class SessionService {
  constructor(@Inject(ACCOUNT_STORE) private readonly store: PostgresStore) {}

  lookup(request: Request) {
    const session = request.session?.staybook;
    if (!session || session.expires <= Date.now()) return undefined;
    // Discard connections from providers removed since this session was stored.
    if (session.connection && !['local', 'openrouter'].includes(session.connection.provider)) {
      delete session.connection;
    }
    if (session.pending && session.pending.provider !== 'openrouter') delete session.pending;
    // AbortController is process-local and must never be serialized into the store.
    if (!Object.getOwnPropertyDescriptor(session, 'activeAnalysis')) {
      Object.defineProperty(session, 'activeAnalysis', { value: undefined, configurable: true, writable: true, enumerable: false });
    }
    Object.defineProperty(session, 'sessionKey', { value: request.sessionID, configurable: true, enumerable: false });
    return session;
  }

  require(request: Request) {
    const session = this.lookup(request);
    if (!session) throw new UnauthorizedException('Sign in to continue.');
    return session;
  }

  async create(request: Request, _response: Response, id: string, name: string) {
    await this.store.login(id, name);
    await new Promise<void>((resolve, reject) => request.session.regenerate(error => error ? reject(error) : resolve()));
    const session: StaybookSession = { user: { id, name }, expires: Date.now() + sessionLifetimeMs, calls: [], connection: preview ? localConnection() : undefined };
    request.session.staybook = session;
    return session;
  }

  disconnect(session: StaybookSession) {
    session.activeAnalysis?.abort();
    delete session.connection;
    delete session.pending;
  }

  async disconnectAndRotate(request: Request) {
    const previous = this.require(request);
    this.disconnect(previous);
    await new Promise<void>((resolve, reject) => request.session.regenerate(error => error ? reject(error) : resolve()));
    const next: StaybookSession = { user: previous.user, expires: previous.expires, calls: [] };
    request.session.staybook = next;
    return next;
  }

  async logout(request: Request, _response: Response) {
    const session = this.lookup(request);
    if (session) this.disconnect(session);
    await new Promise<void>((resolve, reject) => request.session.destroy(error => error ? reject(error) : resolve()));
  }

  local(session: StaybookSession) {
    this.disconnect(session);
    session.connection = localConnection();
  }

  async describe(session?: StaybookSession) {
    const connection = session?.connection;
    return {
      firebase, preview, openRouterModel,
      name: session?.user.name ?? null,
      subscription: session ? await this.store.subscription(session.user.id) : null,
      connection: connection ? { id: connection.id, provider: connection.provider, model: connection.model, manage: managementUrl(connection) } : null,
    };
  }
}
