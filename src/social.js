// Friends and person-to-person conversations.
//
//   GET  /api/friends?today=…         your name, invites waiting for an answer, and friends (with
//                                     unread counts and, for friends who share it, their progress)
//   POST /api/friends/name            set the name friends see
//   POST /api/friends/code            a new invite link (each link works once, for 14 days)
//   POST /api/friends/email           email someone their own invite (also once, 14 days)
//   POST /api/friends/cancel          cancel an invite nobody has accepted yet
//   GET  /api/friends/invite?code=…   who sent this invite (works signed out, for the landing page)
//   POST /api/friends/accept          the invited person accepts: only now do you become friends
//                                     and get a conversation. The invite is spent.
//   GET  /api/rooms/<id>?since=ms     messages changed since `since` (the app polls this while a chat is open),
//                                     and the friend's progress if they share it
//   POST /api/rooms/<id>/messages     send a message (XP for effort is worked out here)
//   POST /api/rooms/<id>/read         mark the conversation read
//   POST /api/rooms/<id>/remove       remove the friend (and optionally block them)
//
// The AI coaching on a message (and reply ideas) are AI routes in peer.js: they go through
// the same gate, limits and billing as the coach.
//
// Consent: a conversation exists only between two people who are friends, and a friendship
// is only ever made by the invited person accepting an invite (the inviter consented by making
// it). Every room route checks the friendship first (roomFor).
//
// Error codes are stable strings the app turns into friendly text.

import { HttpError, json, readJson } from './http.js';
import { newId, sha256Hex } from './crypto.js';
import { sendInviteEmail } from './mail.js';
import { normalizeEmail, checkEmail } from './auth.js';
import { messageXp } from '../public/js/xp.js';
import { presentProgress, clientDay } from '../public/js/friend-progress.js';

export const LIMITS = {
  text: 600, // characters per message
  topic: 200,
  friends: 200,
  page: 200, // messages per poll
  emailsPerDay: 10,
  openInvites: 50, // invites waiting for an answer at once
};

export const INVITE_TTL = 14 * 24 * 60 * 60 * 1000;

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i
export function newInviteCode(length = 10) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(''); // 31 letters: the tiny bias doesn't matter here
}
export const cleanInviteCode = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);

// Names are shown to other people and put into invite emails, so keep them plain:
// letters, numbers, spaces and a little punctuation, no links.
export function cleanName(v) {
  const name = String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 24) throw new HttpError(400, 'bad-name');
  if (!/^[\p{L}\p{M}0-9 .'’-]+$/u.test(name) || /\b(?:https?|www)\b/i.test(name)) throw new HttpError(400, 'bad-name');
  return name;
}

const nameOf = async (env, userId) => (await env.DB.prepare('SELECT display_name FROM profiles WHERE user_id = ?').bind(userId).first())?.display_name || null;

async function needName(env, userId) {
  const name = await nameOf(env, userId);
  if (!name) throw new HttpError(400, 'name-needed');
  return name;
}

// How an emailed invite is listed for the person who sent it: b••@example.com. Only this
// mask is stored; the address itself never is.
export function maskEmail(email) {
  const [local, domain] = String(email).split('@');
  return `${(local || '?')[0]}••@${domain || ''}`;
}

// An invite can be accepted while nobody has accepted it, it hasn't been cancelled, and it hasn't expired.
const LIVE = 'revoked = 0 AND accepted_at IS NULL AND expires_at > ?';

async function pendingInvites(env, userId, now) {
  const { results } = await env.DB.prepare(`SELECT code, kind, email_mask, created_at, expires_at FROM invites WHERE user_id = ? AND ${LIVE} ORDER BY created_at DESC LIMIT ?`).bind(userId, now, LIMITS.openInvites).all();
  return (results || []).map((r) => ({ code: r.code, kind: r.kind === 'email' ? 'email' : 'link', to: r.kind === 'email' ? r.email_mask : null, at: r.created_at, expiresAt: r.expires_at }));
}

// A new single-use invite. Each one is for one person.
async function createInvite(env, userId, now, { kind = 'link', mask = null } = {}) {
  const open = await env.DB.prepare(`SELECT COUNT(*) AS n FROM invites WHERE user_id = ? AND ${LIVE}`).bind(userId, now).first();
  if ((open?.n || 0) >= LIMITS.openInvites) throw new HttpError(400, 'too-many-invites');
  const code = newInviteCode();
  await env.DB.prepare('INSERT INTO invites (code, user_id, created_at, kind, email_mask, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(code, userId, now, kind, mask, now + INVITE_TTL).run();
  return { code, kind, to: mask, at: now, expiresAt: now + INVITE_TTL };
}

// A friend's progress as stored in D1 (only ever selected for friends who share it).
const parseWeek = (raw) => {
  try {
    const w = JSON.parse(raw || '[]');
    return Array.isArray(w) ? w : [];
  } catch {
    return [];
  }
};
const progressFrom = (r, day) =>
  r && r.share ? presentProgress({ share: r.share, asOf: r.as_of, lastDay: r.last_day, run: r.run, best: r.best, level: r.level, week: parseWeek(r.week), known: r.known }, day) : null;

// --- Rooms (a friendship is the conversation between two people) ------------------------

const pair = (x, y) => (x < y ? [x, y] : [y, x]);

// The room, from `userId`'s side, or a 404 if they aren't in it.
async function roomFor(env, roomId, userId) {
  const f = await env.DB.prepare('SELECT * FROM friendships WHERE id = ?').bind(String(roomId || '')).first();
  if (!f || (f.user_a !== userId && f.user_b !== userId)) throw new HttpError(404, 'no-room');
  const mineA = f.user_a === userId;
  return {
    ...f,
    friendId: mineA ? f.user_b : f.user_a,
    myReadAt: mineA ? f.a_read_at : f.b_read_at,
    friendReadAt: mineA ? f.b_read_at : f.a_read_at,
    readColumn: mineA ? 'a_read_at' : 'b_read_at',
  };
}

const parseCoach = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

// What one person sees of a message. Corrections are private: your friend sees your words
// and the conversation moves you used, never the feedback on them.
export function shapeMessage(row, viewerId) {
  const mine = row.sender === viewerId;
  const c = parseCoach(row.coach);
  let coach = null;
  if (c) {
    coach = { moves: c.moves || [] };
    if (mine) Object.assign(coach, { xp: c.xp ?? null, why: c.why || [], feedback: c.feedback || null, upgrade: c.upgrade || null, evidence: c.evidence || [], coached: !!c.coached });
  }
  return { id: row.id, mine, kind: row.kind, text: row.text, at: row.created_at, updatedAt: row.updated_at, coach };
}

export async function getMessageRow(env, roomId, messageId) {
  return env.DB.prepare('SELECT * FROM messages WHERE id = ? AND room_id = ?').bind(String(messageId || ''), roomId).first();
}

// The conversation up to a message (not including it), oldest first: used for XP and the AI's
// context. Messages sent in the same millisecond count as earlier, so nothing is skipped.
export async function contextBefore(env, roomId, upTo, limit = 12) {
  const { results } = await env.DB.prepare('SELECT * FROM messages WHERE room_id = ? AND created_at <= ? AND id != ? ORDER BY created_at DESC, rowid DESC LIMIT ?').bind(roomId, upTo.created_at, upTo.id || '', limit).all();
  return (results || []).reverse();
}

export const roomForUser = roomFor;

// --- Routes ---------------------------------------------------------------------------------

async function overview(env, user, url, now) {
  const me = user.id;
  const day = clientDay(url.searchParams.get('today'), now);
  const { results } = await env.DB.prepare(
    `SELECT f.id, f.created_at, f.last_message_at, p.display_name AS name,
       s.share, s.as_of, s.last_day, s.run, s.best, s.level, s.week, s.known,
       (SELECT COUNT(*) FROM messages m WHERE m.room_id = f.id AND m.sender != ?1
          AND m.created_at > CASE WHEN f.user_a = ?1 THEN f.a_read_at ELSE f.b_read_at END) AS unread,
       (SELECT m.text FROM messages m WHERE m.room_id = f.id ORDER BY m.created_at DESC LIMIT 1) AS last_text,
       (SELECT m.sender = ?1 FROM messages m WHERE m.room_id = f.id ORDER BY m.created_at DESC LIMIT 1) AS last_mine
     FROM friendships f
     LEFT JOIN profiles p ON p.user_id = (CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END)
     LEFT JOIN progress_summary s ON s.user_id = (CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END) AND s.share = 1
     WHERE f.user_a = ?1 OR f.user_b = ?1
     ORDER BY COALESCE(f.last_message_at, f.created_at) DESC`,
  ).bind(me).all();
  const name = await nameOf(env, me);
  return {
    me: { name },
    invites: name ? await pendingInvites(env, me, now) : [],
    friends: (results || []).map((r) => ({
      room: r.id,
      name: r.name || 'A Parlons learner',
      since: r.created_at,
      lastAt: r.last_message_at || null,
      lastText: r.last_text ? String(r.last_text).slice(0, 80) : null,
      lastMine: !!r.last_mine,
      unread: r.unread || 0,
      progress: progressFrom(r, day), // null: not shared, or nothing synced yet
    })),
    unread: (results || []).reduce((n, r) => n + (r.unread || 0), 0),
  };
}

const friendsRoutes = {
  async 'GET '(env, request, url, user, now) {
    return overview(env, user, url, now);
  },

  async 'POST name'(env, request, url, user, now) {
    const { name } = await readJson(request, 2048);
    const clean = cleanName(name);
    await env.DB.prepare('INSERT INTO profiles (user_id, display_name) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name').bind(user.id, clean).run();
    return { ok: true, name: clean };
  },

  // A new invite link, for one person. Older links keep working until they're used or expire.
  async 'POST code'(env, request, url, user, now) {
    await readJson(request, 1024);
    await needName(env, user.id);
    const invite = await createInvite(env, user.id, now);
    return { code: invite.code, invite };
  },

  async 'POST cancel'(env, request, url, user, now) {
    const { code } = await readJson(request, 1024);
    const res = await env.DB.prepare('UPDATE invites SET revoked = 1 WHERE code = ? AND user_id = ? AND revoked = 0 AND accepted_at IS NULL').bind(cleanInviteCode(code), user.id).run();
    if (!res.meta?.changes) throw new HttpError(404, 'no-invite');
    return { ok: true };
  },

  // The invited person's explicit "Accept". Nothing else ever makes a friendship.
  async 'POST accept'(env, request, url, user, now) {
    const { code: raw } = await readJson(request, 1024);
    const code = cleanInviteCode(raw);
    const invite = await env.DB.prepare(`SELECT user_id FROM invites WHERE code = ? AND ${LIVE}`).bind(code, now).first();
    if (!invite) throw new HttpError(404, 'invite-invalid'); // unknown, already used, cancelled or expired
    if (invite.user_id === user.id) throw new HttpError(400, 'invite-self');
    await needName(env, user.id);
    // Blocked either way: answer exactly as for a dead link.
    const blocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (blocker = ?1 AND blocked = ?2) OR (blocker = ?2 AND blocked = ?1)').bind(user.id, invite.user_id).first();
    if (blocked) throw new HttpError(404, 'invite-invalid');

    // Spending the invite and making the friendship happen together, and only while the
    // invite is still live: two people can't both accept the same invite.
    const spend = env.DB.prepare(`UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE code = ? AND ${LIVE}`).bind(now, user.id, code, now);
    const [a, b] = pair(user.id, invite.user_id);
    const existing = await env.DB.prepare('SELECT id FROM friendships WHERE user_a = ? AND user_b = ?').bind(a, b).first();
    if (existing) {
      await spend.run();
      return { room: existing.id, name: await nameOf(env, invite.user_id), existing: true };
    }
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM friendships WHERE user_a = ?1 OR user_b = ?1').bind(user.id).first();
    if ((count?.n || 0) >= LIMITS.friends) throw new HttpError(400, 'too-many-friends');
    const id = newId();
    const [spent] = await env.DB.batch([
      spend,
      env.DB.prepare('INSERT OR IGNORE INTO friendships (id, user_a, user_b, created_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM invites WHERE code = ? AND accepted_by = ? AND accepted_at = ?)').bind(id, a, b, now, code, user.id, now),
    ]);
    if (!spent?.meta?.changes) throw new HttpError(404, 'invite-invalid');
    const room = await env.DB.prepare('SELECT id FROM friendships WHERE user_a = ? AND user_b = ?').bind(a, b).first();
    return { room: room.id, name: await nameOf(env, invite.user_id), existing: room.id !== id };
  },

  async 'POST email'(env, request, url, user, now) {
    const { email: raw } = await readJson(request, 2048);
    const email = normalizeEmail(raw);
    checkEmail(email);
    if (email === user.email) throw new HttpError(400, 'invite-self');
    const name = await needName(env, user.id);
    const hash = await sha256Hex(`invite:${email}`);
    const since = now - 24 * 60 * 60 * 1000;
    const recent = await env.DB.prepare('SELECT email_hash FROM invite_emails WHERE user_id = ? AND created_at > ?').bind(user.id, since).all();
    const rows = recent.results || [];
    if (rows.some((r) => r.email_hash === hash)) return { ok: true, already: true }; // one email per address per day
    if (rows.length >= LIMITS.emailsPerDay) throw new HttpError(429, 'invite-limit');
    const invite = await createInvite(env, user.id, now, { kind: 'email', mask: maskEmail(email) });
    try {
      await sendInviteEmail(env, email, name, `${url.origin}/#/invite/${invite.code}`);
    } catch (err) {
      await env.DB.prepare('DELETE FROM invites WHERE code = ?').bind(invite.code).run(); // nothing was sent
      throw err;
    }
    await env.DB.prepare('INSERT INTO invite_emails (user_id, email_hash, created_at) VALUES (?, ?, ?)').bind(user.id, hash, now).run();
    return { ok: true, invite };
  },
};

// GET /api/friends/invite?code=… : the inviter's name, so the invite page can say who it's from.
export async function invitePreview(env, url, now = Date.now()) {
  const row = await env.DB.prepare('SELECT p.display_name AS name FROM invites i LEFT JOIN profiles p ON p.user_id = i.user_id WHERE i.code = ? AND i.revoked = 0 AND i.accepted_at IS NULL AND i.expires_at > ?').bind(cleanInviteCode(url.searchParams.get('code')), now).first();
  if (!row) throw new HttpError(404, 'invite-invalid');
  return json({ name: row.name || 'A Parlons learner' });
}

const roomRoutes = {
  // Messages changed since `since` (ms). Without it, the latest page.
  async 'GET '(env, request, url, user, now, room) {
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    const q = since
      ? env.DB.prepare('SELECT * FROM messages WHERE room_id = ? AND updated_at >= ? ORDER BY created_at ASC, rowid ASC LIMIT ?').bind(room.id, since, LIMITS.page)
      : env.DB.prepare('SELECT * FROM (SELECT *, rowid AS seq FROM messages WHERE room_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?) ORDER BY created_at ASC, seq ASC').bind(room.id, LIMITS.page);
    const { results } = await q.all();
    let readAt = room.myReadAt;
    if (url.searchParams.get('read') === '1') {
      readAt = now;
      await env.DB.prepare(`UPDATE friendships SET ${room.readColumn} = ? WHERE id = ?`).bind(now, room.id).run();
    }
    const shared = await env.DB.prepare('SELECT * FROM progress_summary WHERE user_id = ? AND share = 1').bind(room.friendId).first();
    return {
      room: room.id,
      friend: { name: (await nameOf(env, room.friendId)) || 'A Parlons learner', readAt: room.friendReadAt, progress: progressFrom(shared, clientDay(url.searchParams.get('today'), now)) },
      messages: (results || []).map((r) => shapeMessage(r, user.id)),
      readAt,
      now, // the next poll asks for changes since this moment
    };
  },

  async 'POST messages'(env, request, url, user, now, room) {
    const body = await readJson(request, 8 * 1024);
    const kind = body.kind === 'topic' ? 'topic' : 'text';
    const text = String(body.text ?? '').replace(/\r\n?/g, '\n').trim();
    if (!text) throw new HttpError(400, 'empty');
    if (text.length > (kind === 'topic' ? LIMITS.topic : LIMITS.text)) throw new HttpError(400, 'too-long');

    // XP for effort is worked out here, so it shows on every device. The AI coaching (if the
    // learner has it) can add to it afterwards; see peer.js.
    let coach = null;
    if (kind === 'text') {
      const before = await contextBefore(env, room.id, { created_at: now }, 12);
      const previous = before.filter((m) => m.sender === user.id && m.kind === 'text').map((m) => m.text);
      const earnedToday = Math.max(0, Math.min(10_000, Number(body.earnedToday) || 0));
      const score = messageXp({ text, previous, suggestions: body.usedIdea ? [text] : [], earnedToday });
      coach = { xp: score.xp, why: score.reasons, moves: [] };
    }
    const id = newId();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO messages (id, room_id, sender, kind, text, created_at, updated_at, coach) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, room.id, user.id, kind, text, now, now, coach ? JSON.stringify(coach) : null),
      // Sending also means you've read everything before it.
      env.DB.prepare(`UPDATE friendships SET last_message_at = ?, ${room.readColumn} = ? WHERE id = ?`).bind(now, now, room.id),
    ]);
    return { message: shapeMessage({ id, room_id: room.id, sender: user.id, kind, text, created_at: now, updated_at: now, coach: coach && JSON.stringify(coach) }, user.id) };
  },

  async 'POST read'(env, request, url, user, now, room) {
    await env.DB.prepare(`UPDATE friendships SET ${room.readColumn} = ? WHERE id = ?`).bind(now, room.id).run();
    return { ok: true, readAt: now };
  },

  // Remove a friend: the conversation goes for both of you. With `block`, they can't add you again.
  async 'POST remove'(env, request, url, user, now, room) {
    const { block } = await readJson(request, 1024);
    const stmts = [env.DB.prepare('DELETE FROM messages WHERE room_id = ?').bind(room.id), env.DB.prepare('DELETE FROM friendships WHERE id = ?').bind(room.id)];
    if (block) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO blocks (blocker, blocked, created_at) VALUES (?, ?, ?)').bind(user.id, room.friendId, now));
    await env.DB.batch(stmts);
    return { ok: true };
  },
};

// Entry point for /api/friends… and /api/rooms/… (the caller has checked the session).
export async function handleSocial(env, request, url, user, now = Date.now()) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', 'friends' | 'rooms', …]
  let result;
  if (parts[1] === 'friends') {
    const route = friendsRoutes[`${request.method} ${parts[2] || ''}`];
    if (!route || parts.length > 3) throw new HttpError(404, 'Not found');
    result = await route(env, request, url, user, now);
  } else {
    if (parts.length < 3 || parts.length > 4) throw new HttpError(404, 'Not found');
    const route = roomRoutes[`${request.method} ${parts[3] || ''}`];
    if (!route) throw new HttpError(404, 'Not found');
    result = await route(env, request, url, user, now, await roomFor(env, parts[2], user.id));
  }
  return json(result);
}

// Everything social a learner leaves behind when they delete their account.
export function deleteSocialStatements(env, userId) {
  const mine = 'SELECT id FROM friendships WHERE user_a = ?1 OR user_b = ?1';
  return [
    env.DB.prepare(`DELETE FROM messages WHERE room_id IN (${mine}) OR sender = ?1`).bind(userId),
    env.DB.prepare('DELETE FROM friendships WHERE user_a = ?1 OR user_b = ?1').bind(userId),
    env.DB.prepare('DELETE FROM blocks WHERE blocker = ?1 OR blocked = ?1').bind(userId),
    env.DB.prepare('DELETE FROM invites WHERE user_id = ?').bind(userId),
    env.DB.prepare('UPDATE invites SET accepted_by = NULL WHERE accepted_by = ?').bind(userId),
    env.DB.prepare('DELETE FROM invite_emails WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM progress_summary WHERE user_id = ?').bind(userId),
  ];
}
