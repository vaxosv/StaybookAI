import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { of } from 'rxjs';
import { AccountService } from '../src/account/account.service';
import { AuthService } from '../src/auth/auth.service';
import type { FirebaseAuthService } from '../src/auth/firebase-auth.service';
import { SessionService } from '../src/auth/session.service';
import { BillingService } from '../src/billing/billing.service';
import { AppConfigService } from '../src/config/app-config.service';
import { EmailService } from '../src/email/email.service';

const ENV_KEYS = [
  'LOCAL_PREVIEW', 'APP_ORIGIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN',
  'FIREBASE_APP_ID', 'PAYPAL_CHECKOUT_ENABLED', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET',
  'AMPLIFY_ENVIRONMENT_NAME', 'RESEND_API_KEY', 'EMAIL_FROM',
] as const;
const VIEW_KEYS = [
  'email', 'emailVerificationAvailable', 'emailVerified', 'firebase', 'name', 'paypal', 'preview',
  'sessionMarker', 'subscription',
];

function saveEnv(t: test.TestContext) {
  const previous = new Map(ENV_KEYS.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.LOCAL_PREVIEW = 'true';
  process.env.APP_ORIGIN = 'http://localhost:4200';
  for (const key of ENV_KEYS.slice(2)) delete process.env[key];
}

function fixture(
  loginCalls: unknown[][],
  accountEmail: { email: string | null; emailVerified: boolean } = { email: 'owner@example.com', emailVerified: true },
) {
  const config = new AppConfigService();
  const accountStore = {
    login: async (...args: unknown[]) => { loginCalls.push(args); },
    accountEmail: async () => accountEmail,
  };
  const accounts = new AccountService(accountStore as never, new EmailService(), config);
  const subscription = { plan: 'subscriber', status: 'active' as const, periodEnd: Date.now() + 60000 };
  const billingStore = {
    subscription: async () => subscription,
    deactivateSubscription: async () => ({ plan: 'free', status: 'active', periodEnd: null }),
  };
  const billing = new BillingService(config, billingStore as never);
  const sessions = new SessionService();
  return { config, accounts, billing, sessions, subscription };
}

test('session view keeps its exact contract across anonymous, signed-in, Resend and PayPal states', async (t) => {
  saveEnv(t);
  const { accounts, billing, sessions, subscription } = fixture([]);
  const auth = new AuthService(sessions, accounts, billing, new AppConfigService(), {} as FirebaseAuthService);

  const anonymous = await auth.describe();
  assert.deepEqual(Object.keys(anonymous).sort(), VIEW_KEYS);
  assert.deepEqual(anonymous, {
    firebase: null,
    preview: true,
    paypal: null,
    sessionMarker: null,
    name: null,
    email: null,
    emailVerified: false,
    emailVerificationAvailable: false,
    subscription: null,
  });

  const session = { sessionMarker: 'marker', user: { id: 'google:owner', name: 'Owner' }, expires: Date.now() + 60000 };
  const signedIn = await auth.describe(session);
  assert.deepEqual(Object.keys(signedIn).sort(), VIEW_KEYS);
  assert.deepEqual(signedIn, {
    firebase: null,
    preview: true,
    paypal: null,
    sessionMarker: 'marker',
    name: 'Owner',
    email: 'owner@example.com',
    emailVerified: true,
    emailVerificationAvailable: false,
    subscription,
  });

  process.env.RESEND_API_KEY = 're_test';
  process.env.EMAIL_FROM = 'Staybook <noreply@staybook.test>';
  assert.equal((await auth.describe(session)).emailVerificationAvailable, true);
  delete process.env.RESEND_API_KEY;
  assert.equal((await auth.describe(session)).emailVerificationAvailable, false);

  process.env.PAYPAL_CHECKOUT_ENABLED = 'true';
  process.env.PAYPAL_CLIENT_ID = 'test-client-id';
  process.env.PAYPAL_CLIENT_SECRET = 'test-client-secret';
  assert.deepEqual((await auth.describe(session)).paypal, {
    clientId: 'test-client-id',
    mode: 'sandbox',
    amount: '1.00',
    currency: 'USD',
  });
  assert.equal((await auth.describe()).paypal, null);
});

test('local sign-in persists Demo Owner before starting a session and rejects when preview is disabled', async (t) => {
  saveEnv(t);
  const loginCalls: unknown[][] = [];
  const { accounts, billing, sessions } = fixture(loginCalls, { email: null, emailVerified: false });
  const auth = new AuthService(sessions, accounts, billing, new AppConfigService(), {} as FirebaseAuthService);
  let regenerated = false;
  const request = {
    session: {
      regenerate(callback: (error?: Error) => void) { regenerated = true; callback(); },
    },
  } as unknown as Request;

  const view = await auth.signInLocal(request);
  assert.equal(regenerated, true);
  assert.deepEqual(loginCalls, [['local', 'Demo Owner', undefined]]);
  assert.equal(view.name, 'Demo Owner');
  assert.ok(view.sessionMarker);
  const stored = (request.session as unknown as { staybook?: { user: { id: string; name: string } } }).staybook;
  assert.deepEqual(stored?.user, { id: 'local', name: 'Demo Owner' });

  delete process.env.LOCAL_PREVIEW;
  await assert.rejects(auth.signInLocal(request), ForbiddenException);
  assert.equal(loginCalls.length, 1);
});

test('Google sign-in persists the verified email before starting a session', async (t) => {
  saveEnv(t);
  const loginCalls: unknown[][] = [];
  const { accounts, billing, sessions } = fixture(loginCalls, { email: 'owner@example.com', emailVerified: true });
  const firebase = {
    verifyGoogle$: (token: string) => {
      assert.equal(token, 'firebase-id-token');
      return of({ id: 'google:google-id', name: 'Owner', email: 'owner@example.com' });
    },
  } as unknown as FirebaseAuthService;
  const auth = new AuthService(sessions, accounts, billing, new AppConfigService(), firebase);
  let regenerated = false;
  const request = {
    session: {
      regenerate(callback: (error?: Error) => void) { regenerated = true; callback(); },
    },
  } as unknown as Request;

  const view = await auth.signInWithGoogle(request, 'firebase-id-token');
  assert.equal(regenerated, true);
  assert.deepEqual(loginCalls, [['google:google-id', 'Owner', 'owner@example.com']]);
  assert.equal(view.name, 'Owner');
  assert.equal(view.email, 'owner@example.com');
  assert.ok(view.sessionMarker);
  const stored = (request.session as unknown as { staybook?: { user: { id: string; name: string } } }).staybook;
  assert.deepEqual(stored?.user, { id: 'google:google-id', name: 'Owner' });
});
