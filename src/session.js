// Cookie sessions. The browser holds a random token; the database holds only its
// SHA-256, so a leaked database can't be used to sign in as anyone.

import { getCookie } from './http.js';
import { randomToken, sha256Hex } from './crypto.js';
import { DAY_MS } from './entitlement.js';

export const COOKIE = 'parlons_session';
const TTL = 30 * DAY_MS; // sliding: every active day pushes the expiry out again
const TOUCH_AFTER = 12 * 60 * 60 * 1000;

export async function createSession(env, userId, request, now = Date.now()) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen, ua) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(await sha256Hex(token), userId, now, now + TTL, now, (request.headers.get('User-Agent') || '').slice(0, 200))
    .run();
  return token;
}

// The cookie outlives any one session row on purpose: the database decides when a session ends.
export const sessionCookie = (token, url) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000${url.protocol === 'https:' ? '; Secure' : ''}`;
export const clearCookie = (url) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${url.protocol === 'https:' ? '; Secure' : ''}`;

const USER_COLUMNS = 'u.id, u.email, u.email_verified, u.created_at, u.verified_at, u.trial_ends_at, u.plan, u.paid_until, u.credit_micros';
// Billing columns arrive with migration 0011; until it is applied, sign-in still works without them.
const BILLING_COLUMNS = ', u.stripe_customer_id, u.subscription_status, u.cancel_at_period_end, u.free_until';

export async function getSessionUser(env, request, now = Date.now()) {
  if (!env.DB) return null;
  const token = getCookie(request, COOKIE);
  if (!token) return null;
  const id = await sha256Hex(token);
  const query = (cols) => env.DB.prepare(`SELECT s.expires_at, s.last_seen, ${cols} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).bind(id).first();
  const row = await query(USER_COLUMNS + BILLING_COLUMNS).catch(() => query(USER_COLUMNS));
  if (!row || row.expires_at < now) return null;
  if (now - row.last_seen > TOUCH_AFTER) {
    await env.DB.prepare('UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?').bind(now, now + TTL, id).run();
  }
  const { expires_at, last_seen, ...user } = row; // eslint-disable-line no-unused-vars
  return user;
}

export async function destroySession(env, request) {
  const token = getCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
}
