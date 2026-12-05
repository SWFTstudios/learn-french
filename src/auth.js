// Email + password accounts with a one-time email code.
//
//   signup  → account created (unverified) and a 6-digit code emailed
//   verify  → the code proves the email; the trial starts; they're signed in
//   login   → password; an unverified account gets a fresh code instead
//   forgot / reset → emailed code, then a new password (signs out every device)
//
// Error codes (the `error` field) are stable strings the app turns into friendly text.

import { HttpError, json, readJson, clientIp, rateLimit } from './http.js';
import { hashPassword, verifyPassword, dummyHash, randomCode, sha256Hex, safeEqual, newId } from './crypto.js';
import { createSession, sessionCookie, clearCookie, getSessionUser, destroySession } from './session.js';
import { sendCodeEmail } from './mail.js';
import { entitlement, trialDays, DAY_MS, num, DEFAULTS } from './entitlement.js';
import { dayTotals, monthTotals, utcDay } from './usage.js';
import { cancelSubscriptionFor, billingOn, prices } from './billing.js';
import { deleteSocialStatements } from './social.js';

const CODE_TTL = 10 * 60 * 1000;
const CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN = 60 * 1000;
const CODES_PER_HOUR = 5;
const LOCK_AFTER = 5;
const LOCK_FOR = 15 * 60 * 1000;

const WEAK = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', 'azertyuiop', 'motdepasse', 'letmein123', 'welcome123']);

export const normalizeEmail = (v) => String(v ?? '').trim().toLowerCase();

export function checkEmail(email) {
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'bad-email');
}

export function checkPassword(password, email) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new HttpError(400, 'weak-password');
  const lower = password.toLowerCase();
  if (WEAK.has(lower) || lower === email || lower === email.split('@')[0]) throw new HttpError(400, 'weak-password');
}

const cleanCode = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 6);

export function publicUser(user, now = Date.now()) {
  return { id: user.id, email: user.email, verified: !!user.email_verified, createdAt: user.created_at };
}

const findUser = (env, email) => env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();

// Issue a new code and email it. Old unused codes for the same purpose stop working.
async function issueCode(env, user, purpose, now) {
  const recent = await env.DB.prepare('SELECT created_at FROM email_codes WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC').bind(user.id, now - 60 * 60 * 1000).all();
  const rows = recent.results || [];
  if (rows.length && now - rows[0].created_at < RESEND_COOLDOWN) {
    throw new HttpError(429, 'cooldown', { retryAfter: Math.ceil((RESEND_COOLDOWN - (now - rows[0].created_at)) / 1000) });
  }
  if (rows.length >= CODES_PER_HOUR) throw new HttpError(429, 'too-many');

  const code = randomCode();
  const id = newId();
  await env.DB.batch([
    env.DB.prepare('UPDATE email_codes SET used = 1 WHERE user_id = ? AND purpose = ? AND used = 0').bind(user.id, purpose),
    env.DB.prepare('INSERT INTO email_codes (id, user_id, purpose, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, user.id, purpose, await sha256Hex(`${user.id}:${purpose}:${code}`), now, now + CODE_TTL),
  ]);
  try {
    await sendCodeEmail(env, user.email, purpose, code);
  } catch (err) {
    await env.DB.prepare('UPDATE email_codes SET used = 1 WHERE id = ?').bind(id).run();
    throw err;
  }
}

// Check a submitted code. Each wrong guess is counted atomically; five wrong guesses burn the code.
async function consumeCode(env, user, purpose, submitted, now) {
  const code = cleanCode(submitted);
  const row = await env.DB.prepare('SELECT id, code_hash FROM email_codes WHERE user_id = ? AND purpose = ? AND used = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1').bind(user.id, purpose, now).first();
  if (!row || code.length !== 6) throw new HttpError(400, 'code');
  const counted = await env.DB.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ? AND used = 0 AND attempts < ? RETURNING attempts').bind(row.id, CODE_ATTEMPTS).first();
  if (!counted) throw new HttpError(400, 'code');
  if (!safeEqual(await sha256Hex(`${user.id}:${purpose}:${code}`), row.code_hash)) {
    if (counted.attempts >= CODE_ATTEMPTS) await env.DB.prepare('UPDATE email_codes SET used = 1 WHERE id = ?').bind(row.id).run();
    throw new HttpError(400, 'code');
  }
  await env.DB.prepare('UPDATE email_codes SET used = 1 WHERE id = ?').bind(row.id).run();
}

// Mark the email as verified (first time only: that is when the trial starts) and sign in.
async function verifiedSession(env, request, url, userId, now) {
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  const trialEnds = user.trial_ends_at || now + trialDays(env) * DAY_MS;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET email_verified = 1, verified_at = COALESCE(verified_at, ?), trial_ends_at = ?, failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').bind(now, trialEnds, now, userId),
    env.DB.prepare('INSERT OR IGNORE INTO profiles (user_id) VALUES (?)').bind(userId),
  ]);
  const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  const token = await createSession(env, userId, request, now);
  return signedIn(env, fresh, token, url, now);
}

function signedIn(env, user, token, url, now) {
  return json({ ok: true, user: publicUser(user, now), entitlement: entitlement(user, now, env) }, 200, token ? { 'Set-Cookie': sessionCookie(token, url) } : {});
}

async function body(request) {
  const b = await readJson(request, 8 * 1024);
  return b;
}

export const authRoutes = {
  async signup(env, request, url, now) {
    const { email: raw, password } = await body(request);
    const email = normalizeEmail(raw);
    checkEmail(email);
    checkPassword(password, email);
    const existing = await findUser(env, email);
    if (existing?.email_verified) throw new HttpError(409, 'exists');
    const hash = await hashPassword(password);
    let user = existing;
    if (existing) {
      // Never verified, so nobody owns this address yet: the newest sign-up replaces the password.
      await env.DB.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').bind(hash, existing.id).run();
    } else {
      user = { id: newId(), email };
      await env.DB.prepare('INSERT INTO users (id, email, pw_hash, created_at) VALUES (?, ?, ?, ?)').bind(user.id, email, hash, now).run();
    }
    await issueCode(env, user, 'verify', now);
    return json({ ok: true, needsVerification: true });
  },

  async verify(env, request, url, now) {
    const { email: raw, code } = await body(request);
    const user = await findUser(env, normalizeEmail(raw));
    if (!user) throw new HttpError(400, 'code');
    await consumeCode(env, user, 'verify', code, now);
    return verifiedSession(env, request, url, user.id, now);
  },

  async resend(env, request, url, now) {
    const { email: raw, purpose } = await body(request);
    const user = await findUser(env, normalizeEmail(raw));
    // Same answer whether or not the account exists, so this can't be used to find accounts.
    if (user && (purpose === 'reset' ? user.email_verified : !user.email_verified)) await issueCode(env, user, purpose === 'reset' ? 'reset' : 'verify', now);
    return json({ ok: true });
  },

  async login(env, request, url, now) {
    const { email: raw, password } = await body(request);
    const user = await findUser(env, normalizeEmail(raw));
    if (user?.locked_until && user.locked_until > now) throw new HttpError(429, 'locked', { retryAfter: Math.ceil((user.locked_until - now) / 1000) });
    const ok = await verifyPassword(String(password ?? ''), user ? user.pw_hash : await dummyHash());
    if (!user || !ok) {
      if (user) {
        await env.DB.prepare('UPDATE users SET failed_logins = failed_logins + 1, locked_until = CASE WHEN failed_logins + 1 >= ? THEN ? ELSE locked_until END WHERE id = ?').bind(LOCK_AFTER, now + LOCK_FOR, user.id).run();
      }
      throw new HttpError(401, 'invalid');
    }
    if (!user.email_verified) {
      await issueCode(env, user, 'verify', now).catch((err) => {
        if (!(err instanceof HttpError && err.message === 'cooldown')) throw err; // a code was just sent: fine
      });
      return json({ ok: true, needsVerification: true });
    }
    await env.DB.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').bind(now, user.id).run();
    return signedIn(env, user, await createSession(env, user.id, request, now), url, now);
  },

  async forgot(env, request, url, now) {
    const { email: raw } = await body(request);
    const user = await findUser(env, normalizeEmail(raw));
    if (user?.email_verified) await issueCode(env, user, 'reset', now).catch((err) => {
      if (!(err instanceof HttpError && ['cooldown', 'too-many'].includes(err.message))) throw err;
    });
    return json({ ok: true });
  },

  async reset(env, request, url, now) {
    const { email: raw, code, password } = await body(request);
    const email = normalizeEmail(raw);
    const user = await findUser(env, email);
    if (!user) throw new HttpError(400, 'code');
    checkPassword(password, email);
    await consumeCode(env, user, 'reset', code, now);
    const hash = await hashPassword(password);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pw_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').bind(hash, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id), // sign out everywhere
    ]);
    // They proved they own the address, so a reset also completes verification.
    return verifiedSession(env, request, url, user.id, now);
  },

  async logout(env, request, url) {
    await destroySession(env, request);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(url) });
  },

  async delete(env, request, url, now) {
    const user = await getSessionUser(env, request, now);
    if (!user) throw new HttpError(401, 'login');
    const { password } = await body(request);
    const full = await env.DB.prepare('SELECT pw_hash FROM users WHERE id = ?').bind(user.id).first();
    if (!(await verifyPassword(String(password ?? ''), full.pw_hash))) throw new HttpError(401, 'invalid');
    await cancelSubscriptionFor(env, user.id); // stop Parlons Pro billing first; if Stripe fails, nothing is deleted
    await deleteUserData(env, user.id);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(url) });
  },
};

// Remove everything we hold about a learner: stored progress, then every database row.
export async function deleteUserData(env, userId) {
  if (env.PROGRESS) {
    let cursor;
    do {
      const page = await env.PROGRESS.list({ prefix: `users/${userId}/`, cursor });
      if (page.objects.length) await env.PROGRESS.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    await env.PROGRESS.delete(`avatars/${userId}`); // their profile photo
  }
  // Migration 0007 is applied by hand, so the table may not exist yet.
  await env.DB.prepare('DELETE FROM notify_prefs WHERE user_id = ?').bind(userId).run().catch(() => {});
  await env.DB.batch([
    ...deleteSocialStatements(env, userId), // friends, conversations, invites
    env.DB.prepare('DELETE FROM usage_events WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM email_codes WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM profiles WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);
}

// GET /api/me: who is signed in, what they may use, and how much of it they've used.
export async function me(env, request, now = Date.now()) {
  const user = await getSessionUser(env, request, now);
  if (!user) return json({ user: null });
  const ent = entitlement(user, now, env);
  const today = await dayTotals(env, utcDay(now), user.id);
  const month = await monthTotals(env, user.id, now);
  const profile = await env.DB.prepare('SELECT level, xp_total, cards_learned, vocab_size, last_sync_at FROM profiles WHERE user_id = ?').bind(user.id).first();
  return json({
    user: publicUser(user, now),
    entitlement: ent,
    usage: { callsToday: today.calls, callsThisMonth: month.calls, dailyTrialLimit: ent.state === 'trial' ? num(env.TRIAL_DAILY_AI_CALLS, DEFAULTS.TRIAL_DAILY_AI_CALLS) : null },
    billing: { on: billingOn(env), prices: prices(env) },
    profile: profile || null,
  });
}

// Entry point for /api/auth/<name>.
export async function handleAuth(env, request, url, name, now = Date.now()) {
  const route = authRoutes[name];
  if (!route) throw new HttpError(404, 'Not found');
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  await rateLimit(env.AUTH_LIMITER, clientIp(request));
  return route(env, request, url, now);
}
