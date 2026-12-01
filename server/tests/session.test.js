import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  clearedSessionCookie, createSessionToken, parseCookies, sessionCookie, sessionSecret, verifySessionToken,
} from '../services/session.js';

const secret = 'a-test-secret-that-is-long-enough';
const original = { secret: process.env.SESSION_SECRET, env: process.env.NODE_ENV };
afterEach(() => {
  for (const [key, value] of [['SESSION_SECRET', original.secret], ['NODE_ENV', original.env]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('a token verifies and gives back the user id', () => {
  const token = createSessionToken('abc123', { secret, now: 1000 });
  const data = verifySessionToken(token, { secret, now: 2000 });
  assert.equal(data.sub, 'abc123');
});

test('a token expires after 8 hours', () => {
  const token = createSessionToken('abc123', { secret, now: 0 });
  assert.ok(verifySessionToken(token, { secret, now: 8 * 3600 * 1000 - 1 }));
  assert.equal(verifySessionToken(token, { secret, now: 8 * 3600 * 1000 }), null);
});

test('a changed payload, a changed signature or a different secret is rejected', () => {
  const token = createSessionToken('abc123', { secret, now: 0 });
  const [payload, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'admin-id', exp: 9e15 })).toString('base64url');
  assert.equal(verifySessionToken(`${forged}.${signature}`, { secret, now: 1 }), null);
  assert.equal(verifySessionToken(`${payload}.${signature.slice(0, -2)}AA`, { secret, now: 1 }), null);
  assert.equal(verifySessionToken(token, { secret: 'another-secret-also-long-enough', now: 1 }), null);
});

test('garbage tokens are rejected without throwing', () => {
  for (const token of [undefined, null, '', 'abc', 'a.b.c', '.', 'a.', { sub: 1 }, 42]) {
    assert.equal(verifySessionToken(token, { secret }), null);
  }
});

test('cookies are parsed and the session cookie is HttpOnly and SameSite=Lax', () => {
  assert.deepEqual(parseCookies('a=1; kts_session=tok.en; b=x=y'), { a: '1', kts_session: 'tok.en', b: 'x=y' });
  assert.deepEqual(parseCookies(undefined), {});
  const cookie = sessionCookie('tok.en');
  assert.match(cookie, /^kts_session=tok\.en; HttpOnly; SameSite=Lax; Path=\/; Max-Age=28800$/);
  assert.match(clearedSessionCookie(), /Max-Age=0/);
});

test('in production the cookie is Secure and a missing SESSION_SECRET stops the server', () => {
  process.env.NODE_ENV = 'production';
  delete process.env.SESSION_SECRET;
  assert.match(sessionCookie('t'), /; Secure$/);
  assert.throws(() => sessionSecret(), /SESSION_SECRET/);
  process.env.SESSION_SECRET = 'short';
  assert.throws(() => sessionSecret(), /SESSION_SECRET/);
  process.env.SESSION_SECRET = secret;
  assert.equal(sessionSecret(), secret);
});
