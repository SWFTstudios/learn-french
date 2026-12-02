// Email notification settings: permission first, then the kinds the learner switched on.
//
//   GET   /api/notify   { emailConsent, friendMessages, practiceReminders }
//   PATCH /api/notify   any of those; the two kinds can only be switched on once emailConsent is true.
//                       { emailConsent: false } takes permission back and switches every kind off.
//
// Anything that sends an optional email must ask `canEmail(env, userId, kind)` first.
// The table comes from migration 0007, which is applied by hand: until then answers 'update-pending'.

import { HttpError, json, readJson } from './http.js';
import { sendFriendMessagesEmail, sendPracticeReminderEmail } from './mail.js';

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

// --- Friend message digests ---------------------------------------------------------------
// Hourly job. Emails someone who allowed it (and switched on "Messages from friends") when a
// friend's 1:1 message has waited unread for a while and they haven't been in the app. One
// digest per learner per cooldown, covering only messages since the last one. Group chats are
// not emailed. Needs migrations 0007 and 0008; without them nothing is sent.

export const MESSAGE_WAIT = 60 * 60_000; // a message must be this old, so a quick reply in the app wins
export const AWAY_AFTER = 2 * 60 * 60_000; // and the learner must have been away this long
export const DIGEST_COOLDOWN = 6 * 60 * 60_000;
const MAX_AGE = 3 * 24 * 60 * 60_000; // nothing older than this is worth an email

export async function sendFriendMessageEmails(env, now = Date.now()) {
  const stats = { sent: 0, failed: 0 };
  const base = String(env.APP_URL || '').replace(/\/$/, '');
  if (!env.EMAIL) return stats;
  if (!base) {
    console.error('APP_URL is not set: friend message emails are paused');
    return stats;
  }
  let due;
  try {
    due = await env.DB.prepare(
      `SELECT u.id, u.email, np.last_friend_email_at AS since
         FROM notify_prefs np JOIN users u ON u.id = np.user_id
        WHERE np.email_consent_at IS NOT NULL AND np.friend_messages = 1 AND u.email_verified = 1
          AND np.last_friend_email_at <= ?1
          AND MAX(COALESCE(u.last_login_at, 0), COALESCE((SELECT MAX(s.last_seen) FROM sessions s WHERE s.user_id = u.id), 0)) < ?2
        LIMIT 100`,
    )
      .bind(now - DIGEST_COOLDOWN, now - AWAY_AFTER)
      .all();
  } catch (err) {
    if (missing(err) || /no such column/i.test(String(err?.message))) return stats; // migrations not applied yet
    throw err;
  }
  for (const u of due.results) {
    const { results } = await env.DB.prepare(
      `SELECT COALESCE(p.display_name, 'A friend') AS name, COUNT(*) AS count
         FROM friendships f JOIN messages m ON m.room_id = f.id
         LEFT JOIN profiles p ON p.user_id = m.sender
        WHERE (f.user_a = ?1 OR f.user_b = ?1) AND m.sender != ?1 AND m.kind = 'text'
          AND m.created_at > MAX(CASE WHEN f.user_a = ?1 THEN f.a_read_at ELSE f.b_read_at END, ?2, ?3)
          AND m.created_at <= ?4
        GROUP BY m.sender ORDER BY MAX(m.created_at) DESC LIMIT 10`,
    )
      .bind(u.id, u.since, now - MAX_AGE, now - MESSAGE_WAIT)
      .all();
    if (!results.length) continue;
    try {
      await sendFriendMessagesEmail(env, u.email, results, `${base}/#/chat`, `${base}/#/settings`);
    } catch {
      stats.failed++; // left as is: the next run tries again, and still covers these messages
      continue;
    }
    stats.sent++;
    await env.DB.prepare('UPDATE notify_prefs SET last_friend_email_at = ? WHERE user_id = ?').bind(now, u.id).run();
  }
  if (stats.sent + stats.failed) console.log('friend message emails', JSON.stringify(stats));
  return stats;
}

// --- Practice reminders --------------------------------------------------------------------
// Hourly job. Emails someone who allowed it (and switched on "Practice reminders") once they
// have been away from the app for a day. At most one per REMINDER_COOLDOWN, only during the
// daytime hours below (UTC: we don't store time zones), and never to someone away for more than
// GIVE_UP_AFTER: a lapsed learner is left alone rather than nagged. Mentions the streak (from
// the progress summary) only when it is still alive. Needs migrations 0007 and 0009.

export const PRACTICE_AWAY_AFTER = 24 * 60 * 60_000;
export const REMINDER_COOLDOWN = 3 * 24 * 60 * 60_000;
export const GIVE_UP_AFTER = 14 * 24 * 60 * 60_000;
export const REMINDER_HOURS = [10, 19]; // UTC, inclusive start, exclusive end

export async function sendPracticeReminderEmails(env, now = Date.now()) {
  const stats = { sent: 0, failed: 0 };
  const base = String(env.APP_URL || '').replace(/\/$/, '');
  if (!env.EMAIL) return stats;
  const hour = new Date(now).getUTCHours();
  if (hour < REMINDER_HOURS[0] || hour >= REMINDER_HOURS[1]) return stats;
  if (!base) {
    console.error('APP_URL is not set: practice reminder emails are paused');
    return stats;
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86_400_000).toISOString().slice(0, 10);
  let due;
  try {
    due = await env.DB.prepare(
      `SELECT u.id, u.email, ps.run, ps.last_day
         FROM notify_prefs np JOIN users u ON u.id = np.user_id
         LEFT JOIN progress_summary ps ON ps.user_id = u.id
        WHERE np.email_consent_at IS NOT NULL AND np.practice_reminders = 1 AND u.email_verified = 1
          AND np.last_practice_email_at <= ?1
          AND MAX(COALESCE(u.last_login_at, 0), COALESCE((SELECT MAX(s.last_seen) FROM sessions s WHERE s.user_id = u.id), 0)) BETWEEN ?3 AND ?2
        LIMIT 100`,
    )
      .bind(now - REMINDER_COOLDOWN, now - PRACTICE_AWAY_AFTER, now - GIVE_UP_AFTER)
      .all();
  } catch (err) {
    if (missing(err) || /no such column/i.test(String(err?.message))) return stats; // migrations not applied yet
    throw err;
  }
  for (const u of due.results) {
    const streak = u.last_day === today || u.last_day === yesterday ? u.run || 0 : 0;
    try {
      await sendPracticeReminderEmail(env, u.email, streak, `${base}/#/`, `${base}/#/settings`);
    } catch {
      stats.failed++; // tried again next hour
      continue;
    }
    stats.sent++;
    await env.DB.prepare('UPDATE notify_prefs SET last_practice_email_at = ? WHERE user_id = ?').bind(now, u.id).run();
  }
  if (stats.sent + stats.failed) console.log('practice reminder emails', JSON.stringify(stats));
  return stats;
}
