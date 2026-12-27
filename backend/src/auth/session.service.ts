import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { randomToken } from './tokens';
import { Session as StaybookSession } from './session.types';
import 'express-session';

declare module 'express-session' {
  interface SessionData { staybook?: StaybookSession; }
}

const sessionLifetimeMs = 60 * 60 * 1000;

@Injectable()
export class SessionService {
  lookup(request: Request) {
    const session = request.session?.staybook;
    if (!session || session.expires <= Date.now()) return undefined;
    if (!session.sessionMarker) session.sessionMarker = randomToken();
    // Remove credentials left in sessions created before the shared provider.
    delete (session as unknown as { connection?: unknown }).connection;
    delete (session as unknown as { pending?: unknown }).pending;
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

  async start(request: Request, user: { id: string; name: string }) {
    await new Promise<void>((resolve, reject) =>
      request.session.regenerate(error => error ? reject(error) : resolve()),
    );
    const session: StaybookSession = {
      sessionMarker: randomToken(),
      user: { id: user.id, name: user.name },
      expires: Date.now() + sessionLifetimeMs,
    };
    request.session.staybook = session;
    return session;
  }

  disconnect(session: StaybookSession) {
    session.activeAnalysis?.abort();
  }

  async logout(request: Request) {
    const session = this.lookup(request);
    if (session) this.disconnect(session);
    await new Promise<void>((resolve, reject) =>
      request.session.destroy(error => error ? reject(error) : resolve()),
    );
  }
}
