import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { AccountService } from '../src/account/account.service';
import { AppConfigService } from '../src/config/app-config.service';
import { EmailService } from '../src/email/email.service';

test('account email state is exposed and email actions use Resend when configured', async (t) => {
  const keys = ['RESEND_API_KEY', 'EMAIL_FROM'] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of keys) delete process.env[key];
  let state: { email: string | null; emailVerified: boolean } = { email: 'owner@example.com', emailVerified: false };
  const store = {
    accountEmail: async () => state,
    updateEmail: async (_id: string, email: string, send: (to: string, token: string) => Promise<unknown>) => {
      const address = email.trim().toLowerCase();
      await send(address, 'T'.repeat(43));
      state = { email: address, emailVerified: false };
      return { linkSent: true };
    },
    resendEmailVerification: async (_id: string, send: (to: string, token: string) => Promise<unknown>) => {
      await send(state.email!, 'R'.repeat(43));
      return { linkSent: true };
    },
    verifyEmail: async (token: string) => (token === 'V'.repeat(43) ? { email: state.email!, emailVerified: true } : null),
  };
  const accounts = new AccountService(store as never, new EmailService(), new AppConfigService());
  assert.deepEqual(await accounts.accountState('local'), { email: 'owner@example.com', emailVerified: false });
  assert.equal(accounts.emailVerificationAvailable(), false);
  await assert.rejects(accounts.updateEmail('local', 'new@example.com'), ServiceUnavailableException);
  await assert.rejects(accounts.resendEmail('local'), ServiceUnavailableException);

  process.env.RESEND_API_KEY = 're_test';
  process.env.EMAIL_FROM = 'Staybook <noreply@staybook.test>';
  const calls: Array<{ url: string; body: Record<string, string> }> = [];
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
  });
  assert.equal(accounts.emailVerificationAvailable(), true);
  assert.deepEqual(await accounts.updateEmail('local', 'New@Example.com'), {
    email: 'new@example.com',
    emailVerified: false,
    linkSent: true,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].body.to, 'new@example.com');
  assert.match(calls[0].body.html, /\/verify-email\?token=TTTT/);
  assert.deepEqual(await accounts.resendEmail('local'), {
    email: 'new@example.com',
    emailVerified: false,
    linkSent: true,
  });
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.html, /\/verify-email\?token=RRRR/);
  assert.deepEqual(await accounts.verifyEmail('V'.repeat(43)), { email: 'new@example.com', emailVerified: true });
  await assert.rejects(accounts.verifyEmail('invalid-token'), (error: unknown) => {
    assert.ok(error instanceof BadRequestException);
    assert.equal(error.message, 'This verification link is invalid or has expired.');
    return true;
  });
});
