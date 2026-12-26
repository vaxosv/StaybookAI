import { BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { randomToken } from './tokens';
import { Session as StaybookSession } from './session.types';
import { firebase, origin, preview } from '../config';
import { resendConfig } from '../email/config';
import { sendResendEmail } from '../email/resend';
import { verificationEmail } from '../email/verification-email';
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

  async create(request: Request, id: string, name: string, email?: string) {
    await this.store.login(id, name, email);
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

  private emailSender() {
    const config = resendConfig();
    if (!config) throw new ServiceUnavailableException('Email verification is currently unavailable.');
    return (to: string, token: string) => sendResendEmail(config, verificationEmail(origin, to, token));
  }

  async updateEmail(request: Request, email: string) {
    const session = this.require(request);
    const send = this.emailSender();
    const result = await this.store.updateEmail(session.user.id, email, send);
    return { ...(await this.store.accountEmail(session.user.id)), linkSent: result.linkSent };
  }

  async resendEmail(request: Request) {
    const session = this.require(request);
    const send = this.emailSender();
    await this.store.resendEmailVerification(session.user.id, send);
    return { ...(await this.store.accountEmail(session.user.id)), linkSent: true };
  }

  async verifyEmail(token: string) {
    const state = await this.store.verifyEmail(token);
    if (!state) throw new BadRequestException('This verification link is invalid or has expired.');
    return state;
  }

  async describe(session?: StaybookSession) {
    const paypal = session ? paypalConfig() : null;
    const email = session ? await this.store.accountEmail(session.user.id) : { email: null, emailVerified: false };
    return {
      firebase, preview,
      paypal: paypal ? { clientId: paypal.id, mode: paypal.mode, amount: paypal.amount.value, currency: paypal.amount.currency_code } : null,
      sessionMarker: session?.sessionMarker ?? null,
      name: session?.user.name ?? null,
      email: email.email,
      emailVerified: email.emailVerified,
      emailVerificationAvailable: Boolean(resendConfig()),
      subscription: session ? await this.store.subscription(session.user.id) : null,
    };
  }
}
