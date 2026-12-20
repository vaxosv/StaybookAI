import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastValueFrom } from 'rxjs';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { UnauthorizedException } from '@nestjs/common';

// This test file runs in its own Node test process. No live credentials are needed.
process.env.FIREBASE_PROJECT_ID = 'staybook-test';
process.env.FIREBASE_API_KEY = 'test-key';
const provider = import('../src/auth/providers/firebase');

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
    firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['original-google-id'] } },
  };
}

test('a verified Firebase Google login keeps the existing Google subscription key', async (t) => {
  const { verifyFirebaseGoogle$ } = await provider;
  const verify = t.mock.method(getAuth(), 'verifyIdToken', async (token: string) => {
    assert.equal(token, 'firebase-id-token');
    return claims();
  });
  const account = await lastValueFrom(verifyFirebaseGoogle$('firebase-id-token'));
  assert.deepEqual(account, { id: 'google:original-google-id', name: 'A user' });
  assert.equal(verify.mock.callCount(), 1);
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
  const { verifyFirebaseGoogle$ } = await provider;
  await assert.rejects(lastValueFrom(verifyFirebaseGoogle$('invalid')), UnauthorizedException);
  const verify = t.mock.method(getAuth(), 'verifyIdToken', async () => claims());
  process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
  try {
    await assert.rejects(lastValueFrom(verifyFirebaseGoogle$('invalid')), UnauthorizedException);
    assert.equal(verify.mock.callCount(), 0);
  } finally {
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  }
});
