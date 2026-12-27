import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastValueFrom } from 'rxjs';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { UnauthorizedException } from '@nestjs/common';

// This test file runs in its own Node test process. No live credentials are needed.
process.env.FIREBASE_PROJECT_ID = 'staybook-test';
process.env.FIREBASE_API_KEY = 'test-key';
const provider = import('../src/auth/firebase-auth.service');
const configProvider = import('../src/config/app-config.service');

async function verifier() {
  const { FirebaseAuthService } = await provider;
  const { AppConfigService } = await configProvider;
  return new FirebaseAuthService(new AppConfigService());
}

function claims(): DecodedIdToken {
  const now = Math.floor(Date.now() / 1000);
  return {
    aud: 'staybook-test',
    iss: 'https://securetoken.google.com/staybook-test',
    uid: 'firebase-uid',
    sub: 'firebase-uid',
    auth_time: now,
    exp: now + 3600,
    iat: now,
    name: 'A user',
    email: 'owner@example.com',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['original-google-id'] } },
  };
}

test('a verified Firebase Google login keeps the existing Google subscription key', async (t) => {
  const auth = await verifier();
  const verify = t.mock.method(getAuth(), 'verifyIdToken', async (token: string) => {
    assert.equal(token, 'firebase-id-token');
    return claims();
  });
  const account = await lastValueFrom(auth.verifyGoogle$('firebase-id-token'));
  assert.deepEqual(account, { id: 'google:original-google-id', name: 'A user', email: 'owner@example.com' });
  assert.equal(verify.mock.callCount(), 1);
});

test('only a verified non-empty email claim is captured from Google sign-in', async () => {
  const { googleAccount } = await provider;
  const original = claims();
  const { email: _email, email_verified: _verified, ...withoutEmail } = original;
  assert.equal(googleAccount(withoutEmail as DecodedIdToken).email, undefined);
  assert.equal(googleAccount({ ...original, email: '   ' }).email, undefined);
  assert.equal(googleAccount({ ...original, email_verified: false }).email, undefined);
  assert.equal(googleAccount({ ...original, email: '  Owner@Example.COM ' }).email, 'owner@example.com');
});

test('only Google logins with an unambiguous provider identity can open a session', async () => {
  const { googleAccount } = await provider;
  const original = claims();
  for (const changes of [
    { sign_in_provider: 'password' },
    { sign_in_provider: 'anonymous' },
    { tenant: 'other' },
    { identities: {} },
    { identities: { 'google.com': ['a', 'b'] } },
    { identities: { 'google.com': [''] } },
  ]) {
    assert.throws(
      () => googleAccount({ ...original, firebase: { ...original.firebase, ...changes } }),
      UnauthorizedException,
    );
  }
  assert.equal(googleAccount({ ...original, auth_time: original.auth_time - 600 }).id, 'google:original-google-id');
  for (const offset of [600]) {
    assert.throws(
      () => googleAccount({ ...original, auth_time: original.auth_time + offset }),
      UnauthorizedException,
    );
  }
});

test('real verifier rejects malformed tokens and emulator mode', async (t) => {
  const auth = await verifier();
  await assert.rejects(lastValueFrom(auth.verifyGoogle$('invalid')), UnauthorizedException);
  const verify = t.mock.method(getAuth(), 'verifyIdToken', async () => claims());
  process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
  try {
    await assert.rejects(lastValueFrom(auth.verifyGoogle$('invalid')), UnauthorizedException);
    assert.equal(verify.mock.callCount(), 0);
  } finally {
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  }
});

test('Firebase JWKS dependency handles RSA public keys in CommonJS', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { retrieveSigningKeys } = require('jwks-rsa/src/utils') as {
    retrieveSigningKeys(keys: unknown[]): Promise<Array<{ getPublicKey(): string; kid: string }>>;
  };
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const keys = await retrieveSigningKeys([{ ...jwk, kid: 'test', alg: 'RS256', use: 'sig' }]);
  assert.equal(keys.length, 1);
  assert.equal(keys[0].kid, 'test');
  assert.match(keys[0].getPublicKey(), /BEGIN PUBLIC KEY/);
});
