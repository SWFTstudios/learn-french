// Email notification settings: permission first, then the kinds the learner switched on.
//
//   GET   /api/notify   { emailConsent, friendMessages, practiceReminders }
//   PATCH /api/notify   any of those; the two kinds can only be switched on once emailConsent is true.
//                       { emailConsent: false } takes permission back and switches every kind off.
//
// Anything that sends an optional email must ask `canEmail(env, userId, kind)` first.
// The table comes from migration 0007, which is applied by hand: until then answers 'update-pending'.

import { HttpError, json, readJson } from './http.js';

const KINDS = { friendMessages: 'friend_messages', practiceReminders: 'practice_reminders' };

const shape = (r) => ({
  emailConsent: !!r?.email_consent_at,
  friendMessages: !!r?.friend_messages,
  practiceReminders: !!r?.practice_reminders,
});

const missing = (err) => /no such table/i.test(String(err?.message || err));

async function row(env, userId) {
  try {
    return await env.DB.prepare('SELECT * FROM notify_prefs WHERE user_id = ?').bind(userId).first();
  } catch (err) {
    if (missing(err)) throw new HttpError(503, 'update-pending');
    throw err;
  }
}

// Allowed only with permission on file AND that kind switched on. Never throws: no table means no.
export async function canEmail(env, userId, kind) {
  const col = KINDS[kind];
  if (!col) return false;
  try {
    const r = await env.DB.prepare('SELECT * FROM notify_prefs WHERE user_id = ?').bind(userId).first();
    return !!(r?.email_consent_at && r[col]);
  } catch {
    return false;
  }
}

export async function handleNotify(env, request, user, now = Date.now()) {
  const current = await row(env, user.id);
  if (request.method === 'GET') return json(shape(current));
  if (request.method !== 'PATCH') throw new HttpError(405, 'Method not allowed');

  const body = await readJson(request, 4 * 1024);
  const next = { ...(current || {}) };
  if (body.emailConsent !== undefined) next.email_consent_at = body.emailConsent ? current?.email_consent_at || now : null;
  for (const [key, col] of Object.entries(KINDS)) {
    if (body[key] === undefined) continue;
    if (body[key] && !next.email_consent_at) throw new HttpError(409, 'consent-required');
    next[col] = body[key] ? 1 : 0;
  }
  if (!next.email_consent_at) Object.values(KINDS).forEach((col) => (next[col] = 0)); // permission withdrawn

  await env.DB.prepare(
    `INSERT INTO notify_prefs (user_id, email_consent_at, friend_messages, practice_reminders) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET email_consent_at = excluded.email_consent_at,
       friend_messages = excluded.friend_messages, practice_reminders = excluded.practice_reminders`,
  )
    .bind(user.id, next.email_consent_at ?? null, next.friend_messages ?? 0, next.practice_reminders ?? 0)
    .run();
  return json(shape(next));
}
