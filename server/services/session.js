// A login session is a signed cookie: "<payload>.<signature>". The payload holds the user id and an
// expiry time, and the signature (HMAC-SHA256 with SESSION_SECRET) proves the server created it.
// Anyone can read the payload, so it holds nothing secret, but nobody can change it without the secret.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE_NAME = 'kts_session';
export const SESSION_HOURS = 8; // about one ranger shift

const DEV_SECRET = 'dev-only-insecure-secret-change-me';
let warned = false;

export function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set (at least 16 characters) when NODE_ENV=production.');
  }
  if (!warned) {
    warned = true;
    console.warn('SESSION_SECRET is not set in server/.env, so a built-in development secret is being used. Add a real one before sharing the app.');
  }
  return DEV_SECRET;
}

const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');

export function createSessionToken(userId, { secret = sessionSecret(), now = Date.now(), hours = SESSION_HOURS } = {}) {
  const payload = Buffer.from(JSON.stringify({ sub: String(userId), exp: now + hours * 3600 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

// Returns { sub, exp } for a genuine, unexpired token, otherwise null.
export function verifySessionToken(token, { secret = sessionSecret(), now = Date.now() } = {}) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.sub !== 'string' || typeof data.exp !== 'number' || data.exp <= now) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index > 0) cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

// HttpOnly: page scripts cannot read the cookie. SameSite=Lax: other websites cannot make the
// browser send it with a form post or a background request. Secure: HTTPS only (in production).
export function sessionCookie(token, { hours = SESSION_HOURS } = {}) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${hours * 3600}${secure}`;
}

export function clearedSessionCookie() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}
