import { ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { randomToken } from './tokens';
import { Session as StaybookSession } from './session.types';
import { firebase, preview } from '../config';
import { ACCOUNT_STORE } from './store-token';
import type { PostgresStore } from './postgres-store';
import 'express-session';
import { capturePayPalOrder, createPayPalOrder, paypalConfig } from './paypal';
import { isSubscriptionActive } from './subscription';

declare module 'express-session' {
  interface SessionData { staybook?: StaybookSession }
}

const sessionLifetimeMs = 60 * 60 * 1000;
@Injectable()
export class SessionService {
  constructor(@Inject(ACCOUNT_STORE) private readonly store: PostgresStore) {}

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

  async create(request: Request, id: string, name: string) {
    await this.store.login(id, name);
    await new Promise<void>((resolve, reject) => request.session.regenerate(error => error ? reject(error) : resolve()));
    const session: StaybookSession = { sessionMarker: randomToken(), user: { id, name }, expires: Date.now() + sessionLifetimeMs };
    request.session.staybook = session;
    return session;
  }

  disconnect(session: StaybookSession) {
    session.activeAnalysis?.abort();
  }

  async logout(request: Request) {
    const session = this.lookup(request);
    if (session) this.disconnect(session);
    await new Promise<void>((resolve, reject) => request.session.destroy(error => error ? reject(error) : resolve()));
  }

  async createSubscriptionOrder(request: Request) {
    const { user } = this.require(request);
    const config = paypalConfig();
    if (!config) throw new ServiceUnavailableException('PayPal checkout is unavailable.');
    if (isSubscriptionActive(await this.store.subscription(user.id))) {
      throw new ConflictException('Your subscription is already active.');
    }
    const order = await createPayPalOrder(config);
    await this.store.savePayPalOrder(user.id, order.id, config.mode, config.amount);
    return order;
  }

  async captureSubscriptionOrder(request: Request, orderId: string) {
    const { user } = this.require(request);
    const config = paypalConfig();
    if (!config) throw new ServiceUnavailableException('PayPal checkout is unavailable.');
    return this.store.completePayPalOrder(user.id, orderId, config.mode, amount => capturePayPalOrder(config, orderId, amount));
  }

  async unsubscribe(request: Request) {
    const session = this.require(request);
    return this.store.deactivateSubscription(session.user.id);
  }

  async describe(session?: StaybookSession) {
    const paypal = session ? paypalConfig() : null;
    return {
      firebase, preview,
      paypal: paypal ? { clientId: paypal.id, mode: paypal.mode, amount: paypal.amount.value, currency: paypal.amount.currency_code } : null,
      sessionMarker: session?.sessionMarker ?? null,
      name: session?.user.name ?? null,
      subscription: session ? await this.store.subscription(session.user.id) : null,
    };
  }
}
