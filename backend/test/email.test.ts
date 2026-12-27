import test from 'node:test';
import assert from 'node:assert/strict';
import { BadGatewayException } from '@nestjs/common';
import { emailInput } from '../src/account/account.schemas';
import { createVerificationToken, hashVerificationToken, verificationEmail } from '../src/email/verification-email';
import { sendResendEmail } from '../src/email/resend.client';

test('email input trims, lowercases and rejects invalid addresses', () => {
  assert.equal(emailInput.parse('  Owner@Example.COM '), 'owner@example.com');
  assert.equal(emailInput.safeParse('not-an-email').success, false);
  assert.equal(emailInput.safeParse(`${'a'.repeat(250)}@example.com`).success, false);
  assert.equal(emailInput.safeParse('owner@exa\nmple.com').success, false);
});

test('verification tokens are random base64url strings whose stored hash is distinct', () => {
  const first = createVerificationToken();
  const second = createVerificationToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  const hash = hashVerificationToken(first);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, first);
  assert.equal(hashVerificationToken(first), hash);
});

test('verification email links to the verify page and names expiry', () => {
  const token = 'A'.repeat(43);
  const message = verificationEmail('https://staybook.test', 'owner@example.com', token);
  assert.equal(message.to, 'owner@example.com');
  assert.equal(message.subject, 'Verify your Staybook email');
  const link = `https://staybook.test/verify-email?token=${token}`;
  assert.ok(message.text.includes(link));
  assert.match(message.text, /24 hours/);
  assert.ok(message.html.includes(`href="${link}"`));
});

test('Resend client posts the message with bearer auth and returns the provider id', async (t) => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ id: 'email_123' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const message = verificationEmail('https://staybook.test', 'owner@example.com', 'B'.repeat(43));
  const id = await sendResendEmail({ apiKey: 're_secret', from: 'Staybook <noreply@staybook.test>' }, message);
  assert.equal(id, 'email_123');
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.redirect, 'error');
  assert.ok(calls[0].init.signal);
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer re_secret');
  assert.equal(headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    from: 'Staybook <noreply@staybook.test>',
    ...message,
  });
});

test('Resend errors are mapped to a safe message without provider details', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ message: 'provider-secret-detail' }), { status: 500 }));
  const config = { apiKey: 're_secret', from: 'Staybook <noreply@staybook.test>' };
  const message = verificationEmail('https://staybook.test', 'owner@example.com', 'C'.repeat(43));
  await assert.rejects(sendResendEmail(config, message), (error: unknown) => {
    assert.ok(error instanceof BadGatewayException);
    assert.equal(error.message, 'Email could not be sent. Please try again.');
    assert.doesNotMatch(error.message, /provider-secret-detail|re_secret|owner@example/);
    return true;
  });
  t.mock.method(globalThis, 'fetch', async () => new Response('not json', { status: 200 }));
  await assert.rejects(sendResendEmail(config, message), BadGatewayException);
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network down'); });
  await assert.rejects(sendResendEmail(config, message), (error: unknown) => {
    assert.ok(error instanceof BadGatewayException);
    assert.equal(error.message, 'Email could not be sent. Please try again.');
    return true;
  });
});
