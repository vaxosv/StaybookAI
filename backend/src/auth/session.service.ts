import { Injectable, OnModuleDestroy, UnauthorizedException } from '@nestjs/common';
import { Request, Response } from 'express';
import { parse, serialize } from 'cookie';
import { randomToken, sha256 } from './tokens';
import { Session, Connection } from './session.types';
import { origin, openRouterModel, firebase, chatgpt, preview } from '../config';
import { Store } from './store';

const sessionLifetimeMs = 60 * 60 * 1000;
const cookie = (id: string, age: number) =>
  serialize('staybook_sid', id, {
    httpOnly: true,
    secure: origin.startsWith('https:'),
    sameSite: 'lax',
    maxAge: age,
    path: '/',
  });
const sessionId = (request: Request) => parse(request.headers.cookie ?? '').staybook_sid || '';
const localConnection = (): Connection => ({
  id: randomToken(),
  provider: 'local',
  model: 'Local calculator',
});

function managementUrl(connection: Connection): string | null {
  switch (connection.provider) {
    case 'openrouter':
      return 'https://openrouter.ai/keys/' + sha256(connection.key).digest('hex');
    case 'chatgpt':
      return 'https://chatgpt.com/#settings/Usage';
    case 'local':
      return null;
  }
}

@Injectable()
export class SessionService implements OnModuleDestroy {
  private readonly entries = new Map<string, Session>();
  private readonly sweep = setInterval(() => {
    for (const [id, session] of this.entries) {
      if (session.expires <= Date.now()) this.remove(id);
      else if (session.pending && session.pending.expires < Date.now()) delete session.pending;
    }
  }, 60_000).unref();
  constructor(private readonly store: Store) {}

  lookup(request: Request) {
    const id = sessionId(request);
    const session = this.entries.get(id);
    if (session && session.expires <= Date.now()) {
      this.remove(id);
      return;
    }
    return session;
  }

  require(request: Request) {
    const session = this.lookup(request);
    if (!session) throw new UnauthorizedException('Sign in to continue.');
    return session;
  }

  create(request: Request, response: Response, id: string, name: string) {
    this.remove(sessionId(request));
    this.store.login(id, name);
    const session: Session = {
      user: { id, name },
      expires: Date.now() + sessionLifetimeMs,
      calls: [],
      connection: preview ? localConnection() : undefined,
    };
    const key = randomToken();
    this.entries.set(key, session);
    response.setHeader('Set-Cookie', cookie(key, sessionLifetimeMs / 1000));
    return session;
  }

  disconnect(session: Session) {
    session.activeAnalysis?.abort();
    delete session.connection;
    delete session.pending;
  }

  private remove(id: string) {
    const old = this.entries.get(id);
    if (old) {
      old.expires = 0;
      this.disconnect(old);
    }
    this.entries.delete(id);
  }

  logout(request: Request, response: Response) {
    this.remove(sessionId(request));
    response.setHeader('Set-Cookie', cookie('', 0));
  }

  local(session: Session) {
    this.disconnect(session);
    session.connection = localConnection();
  }

  describe(session?: Session) {
    const connection = session?.connection;
    return {
      firebase,
      preview,
      chatgpt,
      openRouterModel,
      name: session?.user.name ?? null,
      subscription: session ? this.store.subscription(session.user.id) : null,
      connection: connection
        ? {
            id: connection.id,
            provider: connection.provider,
            model: connection.model,
            manage: managementUrl(connection),
          }
        : null,
    };
  }

  onModuleDestroy() {
    clearInterval(this.sweep);
    for (const id of this.entries.keys()) this.remove(id);
  }
}
