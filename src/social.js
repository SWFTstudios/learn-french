// Friends and person-to-person conversations.
//
//   GET  /api/friends?today=…         your name, invites waiting for an answer, and friends (with
//                                     unread counts and, for friends who share it, their progress)
//   POST /api/friends/name            set the name friends see
//   POST /api/friends/profile         { name?, username?, shareTips? } your profile: the name and @username friends see,
//                                     and whether friends see the language tips on your messages
//   POST /api/friends/avatar          your profile photo (the image itself as the body: JPEG, PNG or WebP, 256 KB at most)
//   DELETE /api/friends/avatar        remove it
//   GET  /api/friends/avatar          your own photo (a friend's is GET /api/rooms/<id>/avatar)
//   POST /api/friends/code            a new invite link (each link works once, for 14 days)
//   POST /api/friends/email           email someone their own invite (also once, 14 days)
//   POST /api/friends/cancel          cancel an invite nobody has accepted yet
//   GET  /api/friends/invite?code=…   who sent this invite (works signed out, for the landing page)
//   GET  /api/friends/rewrites        your own messages you rewrote until the coach found nothing to fix: the first
//                                     version, the perfect one and what changed. The app turns them into review cards.
//   POST /api/friends/accept          the invited person accepts: only now do you become friends
//                                     and get a conversation. The invite is spent.
//   GET  /api/rooms/<id>?since=ms     messages changed since `since` (the app polls this while a chat is open),
//                                     and the friend's progress if they share it
//   POST /api/rooms/<id>/messages     send a message (XP for effort is worked out here)
//   POST /api/rooms/<id>/edit         { message, text } rewrite one of your messages. The first version stays readable
//                                     for both of you, the message shows as edited, and it is coached again (peer.js)
//   POST /api/rooms/<id>/read         mark the conversation read
//   POST /api/rooms/<id>/remove       remove the friend (and optionally block them)
//   GET  /api/rooms/<id>/words        the friend's words, if they share them (see feed.js)
//
// Group chats (room ids start with "g-"; the same room routes work for them):
//   POST /api/groups                  { name, members: [friend room ids] } a new group with some of your friends
//   POST /api/rooms/<g>/rename        rename it
//   POST /api/rooms/<g>/add           { members: [friend room ids] } add some of your friends
//   POST /api/rooms/<g>/leave         leave it (the last one out deletes it)
//
// Messages are 'text', 'topic' (a suggested topic), 'words' (a list of words shared to learn:
// { title, words: [{ fr, en }] }) and, in groups, 'event' (someone joined, left, renamed it).
//
// The activity feed is in feed.js (GET /api/feed, POST /api/feed/cheer).
//
// The AI coaching on a message (and reply ideas) are AI routes in peer.js: they go through
// the same gate, limits and billing as the coach.
//
// Consent: a conversation exists only between two people who are friends, and a friendship
// is only ever made by the invited person accepting an invite (the inviter consented by making
// it). Every room route checks the friendship (or group membership) first (roomFor). You can
// only put your own friends in a group.
//
// Privacy of the coach's notes: the person who wrote a message always sees the tips on it; their
// friend (or the group) sees them too unless they turned "Show my language tips to friends" off.
// XP and course evidence are only ever the writer's.
//
// Error codes are stable strings the app turns into friendly text.

import { HttpError, json, readJson } from './http.js';
import { newId, sha256Hex } from './crypto.js';
import { sendInviteEmail } from './mail.js';
import { normalizeEmail, checkEmail } from './auth.js';
import { messageXp } from '../public/js/xp.js';
import { presentFeedback, cleanFeedback, MAX_EDITS } from '../public/js/tips.js';
import { rewritePair, MAX_REWRITES } from '../public/js/rewrites.js';
import { tidyUsername, usernameProblem, sniffImage, PHOTO_MAX_BYTES } from '../public/js/profile-rules.js';
import { presentProgress, clientDay } from '../public/js/friend-progress.js';
import { feedRoutes, friendWords, deleteFeedStatements } from './feed.js';

export const LIMITS = {
  text: 600, // characters per message
  topic: 200,
  friends: 200,
  page: 200, // messages per poll
  emailsPerDay: 10,
  openInvites: 50, // invites waiting for an answer at once
  shareWords: 200, // words in one shared list (SHARE_MAX in public/js/word-tools.js)
  shareTitle: 60,
  groups: 50, // groups one learner can be in
  groupMembers: 20,
  groupName: 40,
  edits: MAX_EDITS, // rewrites of one message (each is coached again)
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

// --- A database that hasn't had migration 0006 yet ----------------------------------------------
// Code is deployed the moment it is merged, but migrations are applied by hand
// (`wrangler d1 migrations apply`), so for a while the new code can be running against the old
// tables. Rather than fail every friends request on a missing column, the Worker checks for the
// columns of migration 0006 and, while they're missing, runs the old queries: friends and
// conversations keep working, and what needs the new columns (usernames, photos, the tips setting,
// rewriting) answers 'update-pending'. Once the migration is applied it recovers by itself.

export const SCHEMA_RECHECK_MS = 10_000;
const schemaSeen = new WeakMap(); // the DB binding → { ready, at }

export async function schemaReady(env, now = Date.now()) {
  const seen = schemaSeen.get(env.DB);
  if (seen?.ready || (seen && now - seen.at < SCHEMA_RECHECK_MS)) return seen.ready; // once the columns exist they stay
  let ready = true; // if the check itself fails, assume the database is current: anything else would fail the same way
  try {
    const r = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM pragma_table_info('profiles') WHERE name IN ('username', 'avatar_v', 'share_tips')) AS p,
              (SELECT COUNT(*) FROM pragma_table_info('messages') WHERE name IN ('original_text', 'edited_at', 'edit_count')) AS m,
              (SELECT COUNT(*) FROM pragma_table_info('group_messages') WHERE name IN ('original_text', 'edited_at', 'edit_count')) AS g`,
    ).first();
    if (r) ready = r.p === 3 && r.m === 3 && r.g === 3;
  } catch (err) {
    console.error('schema check failed', err);
  }
  schemaSeen.set(env.DB, { ready, at: now });
  return ready;
}

// Things that need the new columns say so, in a way the app turns into friendly text.
const needUpdate = (ready) => {
  if (!ready) throw new HttpError(503, 'update-pending');
};

// --- Profiles: name, @username, photo ---------------------------------------------------------

const avatarKey = (userId) => `avatars/${userId}`;
// A photo's address changes with every upload (?v=), so browsers can keep it for a long time and still never show an old one.
const photoUrl = (base, v) => (v > 0 ? `${base}?v=${v}` : null);

// What the app shows of your own profile.
async function myProfile(env, userId, ready = true) {
  const r = await env.DB.prepare(`SELECT display_name${ready ? ', username, avatar_v, share_tips' : ''} FROM profiles WHERE user_id = ?`).bind(userId).first();
  return { name: r?.display_name || null, username: r?.username || null, photo: photoUrl('/api/friends/avatar', r?.avatar_v), shareTips: ready && r ? !!r.share_tips : true };
}

// Read a request body of at most `max` bytes, stopping as soon as it is clearly too big.
async function readBytes(request, max) {
  if ((Number(request.headers.get('Content-Length')) || 0) > max) throw new HttpError(413, 'photo-too-big');
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      reader.cancel().catch(() => {});
      throw new HttpError(413, 'photo-too-big');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) (out.set(c, at), (at += c.byteLength));
  return out;
}

// A stored photo, as an image response (or a 404 if they have none).
async function photoResponse(env, userId) {
  if (!(await schemaReady(env))) throw new HttpError(404, 'no-photo');
  const row = await env.DB.prepare('SELECT avatar_v FROM profiles WHERE user_id = ?').bind(userId).first();
  if (!env.PROGRESS || !(row?.avatar_v > 0)) throw new HttpError(404, 'no-photo');
  const obj = await env.PROGRESS.get(avatarKey(userId));
  if (!obj) throw new HttpError(404, 'no-photo');
  const bytes = await obj.arrayBuffer();
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(404, 'no-photo');
  return new Response(bytes, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'inline',
    },
  });
}

// The words of a message as sent or rewritten: plain text, not empty, not too long.
function cleanMessageText(raw, max = LIMITS.text) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) throw new HttpError(400, 'empty');
  if (text.length > max) throw new HttpError(400, 'too-long');
  return text;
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

// --- Rooms: a friendship (the conversation between two people) or a group ----------------------

const pair = (x, y) => (x < y ? [x, y] : [y, x]);
export const isGroupId = (id) => String(id || '').startsWith('g-');

// The room, from `userId`'s side, or a 404 if they aren't in it. Friend rooms keep their
// messages in `messages`, groups in `group_messages` (same columns).
async function roomFor(env, roomId, userId) {
  const room = await findRoom(env, roomId, userId);
  room.ready = await schemaReady(env); // can the new columns be used?
  return room;
}

async function findRoom(env, roomId, userId) {
  const id = String(roomId || '');
  if (isGroupId(id)) {
    const g = await env.DB.prepare('SELECT g.*, m.read_at AS my_read_at FROM chat_groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ? WHERE g.id = ?').bind(userId, id).first();
    if (!g) throw new HttpError(404, 'no-room');
    return { ...g, group: true, table: 'group_messages', myReadAt: g.my_read_at };
  }
  const f = await env.DB.prepare('SELECT * FROM friendships WHERE id = ?').bind(id).first();
  if (!f || (f.user_a !== userId && f.user_b !== userId)) throw new HttpError(404, 'no-room');
  const mineA = f.user_a === userId;
  return {
    ...f,
    group: false,
    table: 'messages',
    friendId: mineA ? f.user_b : f.user_a,
    myReadAt: mineA ? f.a_read_at : f.b_read_at,
    friendReadAt: mineA ? f.b_read_at : f.a_read_at,
    readColumn: mineA ? 'a_read_at' : 'b_read_at',
  };
}

const markRead = (env, room, userId, at) =>
  room.group
    ? env.DB.prepare('UPDATE group_members SET read_at = ? WHERE group_id = ? AND user_id = ?').bind(at, room.id, userId)
    : env.DB.prepare(`UPDATE friendships SET ${room.readColumn} = ? WHERE id = ?`).bind(at, room.id);

const touchRoom = (env, room, at) => env.DB.prepare(`UPDATE ${room.group ? 'chat_groups' : 'friendships'} SET last_message_at = ? WHERE id = ?`).bind(at, room.id);

const parseCoach = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

// A shared word list, as stored in a 'words' message: { title, words: [{ fr, en }] }.
export function cleanWordShare(body) {
  const title = String(body.title ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.shareTitle);
  const seen = new Set();
  const words = [];
  for (const w of Array.isArray(body.words) ? body.words : []) {
    const frText = String(w?.fr ?? '').replace(/\s+/g, ' ').trim();
    const en = String(w?.en ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!frText || frText.length > 80 || seen.has(frText.toLowerCase())) continue;
    seen.add(frText.toLowerCase());
    words.push(en ? { fr: frText, en } : { fr: frText });
    if (words.length >= LIMITS.shareWords) break;
  }
  if (!words.length) throw new HttpError(400, 'empty');
  return { title, words };
}

const parseShare = (text) => {
  try {
    const v = JSON.parse(text);
    return { title: String(v.title || ''), words: Array.isArray(v.words) ? v.words : [] };
  } catch {
    return { title: '', words: [] };
  }
};

// What one person sees of a message. Everyone in the room sees the words, the conversation moves
// and, unless the writer turned it off, the language tips (what was off, the fix, the percentage
// that was right). XP and course evidence are the writer's alone. If the message was rewritten,
// both see that it was, and the first version with the tips it got. In groups, `by` is the sender's name.
export function shapeMessage(row, viewerId) {
  const mine = row.sender === viewerId;
  const c = parseCoach(row.coach);
  const tipsShown = mine || row.tips_shared == null || !!row.tips_shared; // no profile row yet: the default is on
  let coach = null;
  if (c) {
    coach = { moves: c.moves || [] };
    const tips = tipsShown ? presentFeedback(row.text, c.feedback) : null;
    if (tips) coach.feedback = tips;
    if (tipsShown && c.upgrade) coach.upgrade = c.upgrade;
    if (tipsShown && c.was && row.original_text) coach.was = presentFeedback(row.original_text, c.was);
    if (mine) Object.assign(coach, { xp: c.xp ?? null, why: c.why || [], feedback: tips || null, upgrade: c.upgrade || null, evidence: c.evidence || [], coached: !!c.coached });
  }
  const out = { id: row.id, mine, kind: row.kind, text: row.text, at: row.created_at, updatedAt: row.updated_at, coach };
  if (row.edited_at && row.kind === 'text') out.edited = { at: row.edited_at, count: row.edit_count || 1, original: row.original_text || '' };
  if (row.kind === 'words') Object.assign(out, parseShare(row.text), { text: '' });
  if (row.sender_name !== undefined) out.by = mine ? 'You' : row.sender_name || 'A Parlons learner';
  return out;
}

// One line for a conversation list.
const preview = (kind, text) => {
  if (!text) return null;
  if (kind === 'words') {
    const n = parseShare(text).words.length;
    return `Shared ${n} word${n === 1 ? '' : 's'}`;
  }
  return String(text).slice(0, 80);
};

// Each message comes with whether its writer shows their language tips to others (tips_shared), and in groups their name.
const selectMessages = (room) => {
  const tips = room.ready === false ? '' : ', p.share_tips AS tips_shared'; // not there before migration 0006
  return room.group
    ? `SELECT m.*, p.display_name AS sender_name${tips} FROM group_messages m LEFT JOIN profiles p ON p.user_id = m.sender`
    : `SELECT m.*${tips} FROM messages m LEFT JOIN profiles p ON p.user_id = m.sender`;
};

export async function getMessageRow(env, room, messageId) {
  return env.DB.prepare(`${selectMessages(room)} WHERE m.id = ? AND m.room_id = ?`).bind(String(messageId || ''), room.id).first();
}

// The conversation up to a message (not including it), oldest first: used for XP and the AI's
// context. Messages sent in the same millisecond count as earlier, so nothing is skipped.
export async function contextBefore(env, room, upTo, limit = 12) {
  const { results } = await env.DB.prepare(`${selectMessages(room)} WHERE m.room_id = ? AND m.created_at <= ? AND m.id != ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`).bind(room.id, upTo.created_at, upTo.id || '', limit).all();
  return (results || []).reverse();
}

export const roomForUser = roomFor;

// --- Routes ---------------------------------------------------------------------------------

async function groupsOf(env, me) {
  const { results } = await env.DB.prepare(
    `SELECT g.id, g.name, g.owner, g.created_at, g.last_message_at,
       (SELECT COUNT(*) FROM group_messages m WHERE m.room_id = g.id AND m.sender != ?1 AND m.kind != 'event' AND m.created_at > gm.read_at) AS unread,
       (SELECT m.text FROM group_messages m WHERE m.room_id = g.id AND m.kind != 'event' ORDER BY m.created_at DESC LIMIT 1) AS last_text,
       (SELECT m.kind FROM group_messages m WHERE m.room_id = g.id AND m.kind != 'event' ORDER BY m.created_at DESC LIMIT 1) AS last_kind,
       (SELECT CASE WHEN m.sender = ?1 THEN 'You' ELSE p.display_name END FROM group_messages m LEFT JOIN profiles p ON p.user_id = m.sender WHERE m.room_id = g.id AND m.kind != 'event' ORDER BY m.created_at DESC LIMIT 1) AS last_by
     FROM group_members gm JOIN chat_groups g ON g.id = gm.group_id
     WHERE gm.user_id = ?1
     ORDER BY COALESCE(g.last_message_at, g.created_at) DESC`,
  ).bind(me).all();
  const rows = results || [];
  const members = new Map();
  if (rows.length) {
    const { results: ms } = await env.DB.prepare(
      `SELECT gm.group_id, gm.user_id = ?1 AS me, p.display_name AS name FROM group_members gm LEFT JOIN profiles p ON p.user_id = gm.user_id
       WHERE gm.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?1) ORDER BY gm.joined_at`,
    ).bind(me).all();
    for (const m of ms || []) if (!m.me) members.set(m.group_id, [...(members.get(m.group_id) || []), m.name || 'A Parlons learner']);
  }
  return rows.map((r) => ({
    room: r.id,
    name: r.name,
    members: members.get(r.id) || [],
    since: r.created_at,
    lastAt: r.last_message_at || null,
    lastText: preview(r.last_kind, r.last_text),
    lastBy: r.last_by || null,
    unread: r.unread || 0,
  }));
}

async function overview(env, user, url, now) {
  const me = user.id;
  const ready = await schemaReady(env, now);
  const day = clientDay(url.searchParams.get('today'), now);
  const { results } = await env.DB.prepare(
    `SELECT f.id, f.created_at, f.last_message_at, p.display_name AS name${ready ? ', p.username, p.avatar_v' : ''},
       s.share, s.as_of, s.last_day, s.run, s.best, s.level, s.week, s.known, s.share_words,
       (SELECT COUNT(*) FROM messages m WHERE m.room_id = f.id AND m.sender != ?1
          AND m.created_at > CASE WHEN f.user_a = ?1 THEN f.a_read_at ELSE f.b_read_at END) AS unread,
       (SELECT m.text FROM messages m WHERE m.room_id = f.id ORDER BY m.created_at DESC LIMIT 1) AS last_text,
       (SELECT m.kind FROM messages m WHERE m.room_id = f.id ORDER BY m.created_at DESC LIMIT 1) AS last_kind,
       (SELECT m.sender = ?1 FROM messages m WHERE m.room_id = f.id ORDER BY m.created_at DESC LIMIT 1) AS last_mine
     FROM friendships f
     LEFT JOIN profiles p ON p.user_id = (CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END)
     LEFT JOIN progress_summary s ON s.user_id = (CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END) AND s.share = 1
     WHERE f.user_a = ?1 OR f.user_b = ?1
     ORDER BY COALESCE(f.last_message_at, f.created_at) DESC`,
  ).bind(me).all();
  const mine = await myProfile(env, me, ready);
  const name = mine.name;
  const groups = await groupsOf(env, me);
  const friends = (results || []).map((r) => ({
    room: r.id,
    name: r.name || 'A Parlons learner',
    username: r.username || null,
    photo: photoUrl(`/api/rooms/${encodeURIComponent(r.id)}/avatar`, r.avatar_v),
    since: r.created_at,
    lastAt: r.last_message_at || null,
    lastText: preview(r.last_kind, r.last_text),
    lastMine: !!r.last_mine,
    unread: r.unread || 0,
    progress: progressFrom(r, day), // null: not shared, or nothing synced yet
    sharesWords: !!(r.share && r.share_words),
  }));
  return {
    me: mine,
    ...(ready ? {} : { needsUpdate: true }), // the app says that new features are on their way
    invites: name ? await pendingInvites(env, me, now) : [],
    friends,
    groups,
    unread: friends.reduce((n, f) => n + f.unread, 0) + groups.reduce((n, g) => n + g.unread, 0),
  };
}

const friendsRoutes = {
  async 'GET '(env, request, url, user, now) {
    return overview(env, user, url, now);
  },

  // Personal flashcards: your own messages that you rewrote until the coach marked them 100%.
  // Each pair is the first version (how you put the thought together) and the perfect one (how
  // it's said), with the fixes the coach gave the first version. Only the writer gets them.
  async 'GET rewrites'(env, request, url, user) {
    if (!(await schemaReady(env))) return { rewrites: [] };
    const cols = 'm.id, m.text, m.original_text, m.coach, m.created_at, m.edited_at';
    const [friendRows, groupRows] = await Promise.all([
      env.DB.prepare(
        `SELECT ${cols}, p.display_name AS to_name FROM messages m JOIN friendships f ON f.id = m.room_id
         LEFT JOIN profiles p ON p.user_id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
         WHERE m.sender = ?1 AND m.kind = 'text' AND m.edited_at IS NOT NULL ORDER BY m.edited_at DESC LIMIT ?2`,
      ).bind(user.id, MAX_REWRITES * 2).all(),
      env.DB.prepare(
        `SELECT ${cols}, g.name AS to_name FROM group_messages m JOIN chat_groups g ON g.id = m.room_id
         WHERE m.sender = ?1 AND m.kind = 'text' AND m.edited_at IS NOT NULL ORDER BY m.edited_at DESC LIMIT ?2`,
      ).bind(user.id, MAX_REWRITES * 2).all(),
    ]);
    const rewrites = [...(friendRows.results || []), ...(groupRows.results || [])]
      .sort((a, b) => b.edited_at - a.edited_at)
      .map((r) => rewritePair({ id: r.id, original: r.original_text, text: r.text, coach: parseCoach(r.coach), at: r.created_at, editedAt: r.edited_at, to: r.to_name }))
      .filter(Boolean)
      .slice(0, MAX_REWRITES);
    return { rewrites };
  },

  async 'POST name'(env, request, url, user, now) {
    const { name } = await readJson(request, 2048);
    const clean = cleanName(name);
    await env.DB.prepare('INSERT INTO profiles (user_id, display_name) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name').bind(user.id, clean).run();
    return { ok: true, name: clean };
  },

  // Your profile: any of the name, the @username and the tips choice. Usernames are unique.
  async 'POST profile'(env, request, url, user, now) {
    const body = await readJson(request, 2048);
    const ready = await schemaReady(env, now);
    if (!ready && (body.username !== undefined || body.shareTips !== undefined)) needUpdate(ready);
    const sets = [];
    const args = [];
    if (body.name !== undefined) {
      sets.push('display_name = ?');
      args.push(cleanName(body.name));
    }
    if (body.username !== undefined) {
      if (body.username === null || String(body.username).trim() === '') sets.push('username = NULL');
      else {
        const problem = usernameProblem(body.username);
        if (problem) throw new HttpError(400, problem);
        const username = tidyUsername(body.username);
        const taken = await env.DB.prepare('SELECT 1 FROM profiles WHERE username = ? AND user_id != ?').bind(username, user.id).first();
        if (taken) throw new HttpError(409, 'username-taken');
        sets.push('username = ?');
        args.push(username);
      }
    }
    if (body.shareTips !== undefined) {
      sets.push('share_tips = ?');
      args.push(body.shareTips ? 1 : 0);
    }
    if (!sets.length) throw new HttpError(400, 'empty');
    await env.DB.prepare('INSERT OR IGNORE INTO profiles (user_id) VALUES (?)').bind(user.id).run();
    try {
      await env.DB.prepare(`UPDATE profiles SET ${sets.join(', ')} WHERE user_id = ?`).bind(...args, user.id).run();
    } catch (err) {
      if (/UNIQUE/i.test(String(err?.message))) throw new HttpError(409, 'username-taken'); // two people chose it at once
      throw err;
    }
    return { ok: true, me: await myProfile(env, user.id, ready) };
  },

  // Your photo: the image is the request body. What is stored is checked by its own bytes (never SVG)
  // and is small; the app has already shrunk it to a square.
  async 'POST avatar'(env, request, url, user, now) {
    needUpdate(await schemaReady(env, now));
    if (!env.PROGRESS) throw new HttpError(503, 'off');
    if (!/^image\/(?:jpeg|png|webp)\b/i.test(request.headers.get('Content-Type') || '')) throw new HttpError(415, 'bad-photo');
    const bytes = await readBytes(request, PHOTO_MAX_BYTES);
    const type = sniffImage(bytes);
    if (!type) throw new HttpError(400, 'bad-photo');
    await env.PROGRESS.put(avatarKey(user.id), bytes, { httpMetadata: { contentType: type } });
    await env.DB.prepare('INSERT INTO profiles (user_id, avatar_v) VALUES (?, 1) ON CONFLICT(user_id) DO UPDATE SET avatar_v = avatar_v + 1').bind(user.id).run();
    return { ok: true, me: await myProfile(env, user.id) };
  },

  async 'DELETE avatar'(env, request, url, user, now) {
    needUpdate(await schemaReady(env, now));
    await env.DB.prepare('UPDATE profiles SET avatar_v = 0 WHERE user_id = ?').bind(user.id).run();
    if (env.PROGRESS) await env.PROGRESS.delete(avatarKey(user.id));
    return { ok: true, me: await myProfile(env, user.id) };
  },

  async 'GET avatar'(env, request, url, user) {
    return photoResponse(env, user.id);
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

// Group members, as the people in it see them.
async function membersOf(env, groupId, me) {
  const { results } = await env.DB.prepare('SELECT gm.user_id, gm.read_at, gm.joined_at, p.display_name AS name FROM group_members gm LEFT JOIN profiles p ON p.user_id = gm.user_id WHERE gm.group_id = ? ORDER BY gm.joined_at').bind(groupId).all();
  return (results || []).map((m) => ({ name: m.user_id === me ? 'You' : m.name || 'A Parlons learner', me: m.user_id === me, readAt: m.read_at }));
}

// Friends named by their room ids (the app never sees other people's user ids). Unknown or
// someone else's rooms are skipped.
async function friendsByRoom(env, me, rooms) {
  const ids = [...new Set((Array.isArray(rooms) ? rooms : []).map(String))].filter((r) => !isGroupId(r)).slice(0, LIMITS.groupMembers);
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(`SELECT user_a, user_b FROM friendships WHERE id IN (${ids.map(() => '?').join(',')}) AND (user_a = ? OR user_b = ?)`).bind(...ids, me, me).all();
  return (results || []).map((f) => (f.user_a === me ? f.user_b : f.user_a));
}

export function cleanGroupName(v) {
  const name = String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > LIMITS.groupName || /\b(?:https?|www)\b/i.test(name) || /[<>]/.test(name)) throw new HttpError(400, 'bad-group-name');
  return name;
}

const eventMessage = (env, room, userId, text, now) =>
  env.DB.prepare("INSERT INTO group_messages (id, room_id, sender, kind, text, created_at, updated_at) VALUES (?, ?, ?, 'event', ?, ?, ?)").bind(newId(), room.id, userId, text, now, now);

const groupRoutes = {
  // A new group: a name and some of your friends (by their room ids).
  async 'POST '(env, request, url, user, now) {
    const body = await readJson(request, 8 * 1024);
    const myName = await needName(env, user.id);
    const name = cleanGroupName(body.name);
    const members = await friendsByRoom(env, user.id, body.members);
    if (!members.length) throw new HttpError(400, 'group-needs-friends');
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?').bind(user.id).first();
    if ((count?.n || 0) >= LIMITS.groups) throw new HttpError(400, 'too-many-groups');
    const id = `g-${newId()}`;
    const room = { id, group: true };
    await env.DB.batch([
      env.DB.prepare('INSERT INTO chat_groups (id, name, owner, created_at, last_message_at) VALUES (?, ?, ?, ?, ?)').bind(id, name, user.id, now, now),
      ...[user.id, ...members].slice(0, LIMITS.groupMembers).map((m) => env.DB.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at, read_at, added_by) VALUES (?, ?, ?, ?, ?)').bind(id, m, now, m === user.id ? now : 0, user.id)),
      eventMessage(env, room, user.id, `${myName} started the group “${name}”`, now),
    ]);
    return { room: id, name };
  },
};

const roomRoutes = {
  // Messages changed since `since` (ms). Without it, the latest page.
  async 'GET '(env, request, url, user, now, room) {
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    const sel = selectMessages(room);
    const q = since
      ? env.DB.prepare(`${sel} WHERE m.room_id = ? AND m.updated_at >= ? ORDER BY m.created_at ASC, m.rowid ASC LIMIT ?`).bind(room.id, since, LIMITS.page)
      : env.DB.prepare(`SELECT * FROM (${sel.replace('SELECT m.*', 'SELECT m.*, m.rowid AS seq')} WHERE m.room_id = ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?) ORDER BY created_at ASC, seq ASC`).bind(room.id, LIMITS.page);
    const { results } = await q.all();
    let readAt = room.myReadAt;
    if (url.searchParams.get('read') === '1') {
      readAt = now;
      await markRead(env, room, user.id, now).run();
    }
    const out = { room: room.id, messages: (results || []).map((r) => shapeMessage(r, user.id)), readAt, now };
    if (!room.ready) out.needsUpdate = true; // the next poll asks for changes since `now`
    if (room.group) {
      out.group = { name: room.name, owner: room.owner === user.id, members: await membersOf(env, room.id, user.id) };
    } else {
      const shared = await env.DB.prepare('SELECT * FROM progress_summary WHERE user_id = ? AND share = 1').bind(room.friendId).first();
      const who = await env.DB.prepare(`SELECT display_name${room.ready ? ', username, avatar_v' : ''} FROM profiles WHERE user_id = ?`).bind(room.friendId).first();
      out.friend = {
        name: who?.display_name || 'A Parlons learner',
        username: who?.username || null,
        photo: photoUrl(`/api/rooms/${encodeURIComponent(room.id)}/avatar`, who?.avatar_v),
        readAt: room.friendReadAt,
        progress: progressFrom(shared, clientDay(url.searchParams.get('today'), now)),
        sharesWords: !!(shared && shared.share_words),
      };
    }
    return out;
  },

  async 'POST messages'(env, request, url, user, now, room) {
    const body = await readJson(request, 48 * 1024); // room for a shared list of 200 words with meanings
    const kind = ['topic', 'words'].includes(body.kind) ? body.kind : 'text';
    let text;
    if (kind === 'words') text = JSON.stringify(cleanWordShare(body));
    else {
      text = String(body.text ?? '').replace(/\r\n?/g, '\n').trim();
      if (!text) throw new HttpError(400, 'empty');
      if (text.length > (kind === 'topic' ? LIMITS.topic : LIMITS.text)) throw new HttpError(400, 'too-long');
    }

    // XP for effort is worked out here, so it shows on every device. The AI coaching (if the
    // learner has it) can add to it afterwards; see peer.js.
    let coach = null;
    if (kind === 'text') {
      const before = await contextBefore(env, room, { created_at: now }, 12);
      const previous = before.filter((m) => m.sender === user.id && m.kind === 'text').map((m) => m.text);
      const earnedToday = Math.max(0, Math.min(10_000, Number(body.earnedToday) || 0));
      const score = messageXp({ text, previous, suggestions: body.usedIdea ? [text] : [], earnedToday });
      coach = { xp: score.xp, why: score.reasons, moves: [] };
    }
    const id = newId();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO ${room.table} (id, room_id, sender, kind, text, created_at, updated_at, coach) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, room.id, user.id, kind, text, now, now, coach ? JSON.stringify(coach) : null),
      touchRoom(env, room, now),
      markRead(env, room, user.id, now), // sending also means you've read everything before it
    ]);
    const row = { id, room_id: room.id, sender: user.id, kind, text, created_at: now, updated_at: now, coach: coach && JSON.stringify(coach) };
    if (room.group) row.sender_name = null;
    return { message: shapeMessage(row, user.id) };
  },

  // Rewrite one of your messages. The first version is kept and shown to both of you as the original,
  // the XP it earned stays, and the app asks the coach about the new words (peer.js).
  async 'POST edit'(env, request, url, user, now, room) {
    needUpdate(room.ready);
    const body = await readJson(request, 16 * 1024);
    const row = await getMessageRow(env, room, body.message);
    if (!row || row.sender !== user.id || row.kind !== 'text') throw new HttpError(404, 'no-message');
    const text = cleanMessageText(body.text);
    if (text === row.text) throw new HttpError(400, 'unchanged');
    if ((row.edit_count || 0) >= LIMITS.edits) throw new HttpError(400, 'too-many-edits');
    const prior = parseCoach(row.coach) || {};
    // What the coach said about the very first version stays with the original; later rewrites keep it.
    const was = row.original_text ? prior.was || null : prior.feedback ? cleanFeedback(prior.feedback) : null;
    const coach = { xp: prior.xp ?? 0, why: prior.why || [], moves: [], coached: false, ...(was ? { was } : {}) };
    const original = row.original_text || row.text;
    await env.DB.prepare(`UPDATE ${room.table} SET text = ?, original_text = ?, edited_at = ?, edit_count = edit_count + 1, coach = ?, updated_at = ? WHERE id = ? AND sender = ?`).bind(text, original, now, JSON.stringify(coach), now, row.id, user.id).run();
    return { message: shapeMessage({ ...row, text, original_text: original, edited_at: now, edit_count: (row.edit_count || 0) + 1, coach: JSON.stringify(coach), updated_at: now }, user.id) };
  },

  // A friend's photo, if they have one. Friend rooms only: people you share a group with aren't shown it.
  async 'GET avatar'(env, request, url, user, now, room) {
    if (room.group) throw new HttpError(404, 'Not found');
    return photoResponse(env, room.friendId);
  },

  async 'POST read'(env, request, url, user, now, room) {
    await markRead(env, room, user.id, now).run();
    return { ok: true, readAt: now };
  },

  // A friend's words (from My words), if they share them. Friend rooms only: being in a group
  // with someone doesn't show you their words.
  async 'GET words'(env, request, url, user, now, room) {
    if (room.group) throw new HttpError(404, 'Not found');
    return { name: (await nameOf(env, room.friendId)) || 'A Parlons learner', ...(await friendWords(env, room.friendId)) };
  },

  // Remove a friend: the conversation goes for both of you. With `block`, they can't add you again.
  async 'POST remove'(env, request, url, user, now, room) {
    if (room.group) throw new HttpError(404, 'Not found');
    const { block } = await readJson(request, 1024);
    const stmts = [env.DB.prepare('DELETE FROM messages WHERE room_id = ?').bind(room.id), env.DB.prepare('DELETE FROM friendships WHERE id = ?').bind(room.id)];
    if (block) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO blocks (blocker, blocked, created_at) VALUES (?, ?, ?)').bind(user.id, room.friendId, now));
    await env.DB.batch(stmts);
    return { ok: true };
  },

  // Groups: rename, add your friends, leave.
  async 'POST rename'(env, request, url, user, now, room) {
    if (!room.group) throw new HttpError(404, 'Not found');
    const { name: raw } = await readJson(request, 2048);
    const name = cleanGroupName(raw);
    const me = await needName(env, user.id);
    await env.DB.batch([env.DB.prepare('UPDATE chat_groups SET name = ? WHERE id = ?').bind(name, room.id), eventMessage(env, room, user.id, `${me} renamed the group “${name}”`, now)]);
    return { ok: true, name };
  },

  async 'POST add'(env, request, url, user, now, room) {
    if (!room.group) throw new HttpError(404, 'Not found');
    const { members: rooms } = await readJson(request, 8 * 1024);
    const me = await needName(env, user.id);
    const candidates = await friendsByRoom(env, user.id, rooms);
    const { results: current } = await env.DB.prepare('SELECT user_id FROM group_members WHERE group_id = ?').bind(room.id).all();
    const inGroup = new Set((current || []).map((r) => r.user_id));
    const adding = candidates.filter((id) => !inGroup.has(id)).slice(0, Math.max(0, LIMITS.groupMembers - inGroup.size));
    if (!adding.length) throw new HttpError(400, candidates.length ? 'group-full' : 'group-needs-friends');
    const names = await Promise.all(adding.map(async (id) => (await nameOf(env, id)) || 'a friend'));
    await env.DB.batch([
      ...adding.map((id) => env.DB.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at, read_at, added_by) VALUES (?, ?, ?, 0, ?)').bind(room.id, id, now, user.id)),
      eventMessage(env, room, user.id, `${me} added ${names.join(', ')}`, now),
      touchRoom(env, room, now),
    ]);
    return { ok: true, added: names };
  },

  // Leave a group. The last one out deletes it.
  async 'POST leave'(env, request, url, user, now, room) {
    if (!room.group) throw new HttpError(404, 'Not found');
    await readJson(request, 1024);
    const me = (await nameOf(env, user.id)) || 'Someone';
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND user_id != ?').bind(room.id, user.id).first();
    if (!left?.n) {
      await env.DB.batch([env.DB.prepare('DELETE FROM group_messages WHERE room_id = ?').bind(room.id), env.DB.prepare('DELETE FROM group_members WHERE group_id = ?').bind(room.id), env.DB.prepare('DELETE FROM chat_groups WHERE id = ?').bind(room.id)]);
      return { ok: true, deleted: true };
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').bind(room.id, user.id),
      // Whoever made it is gone: the longest-standing member looks after it now.
      env.DB.prepare('UPDATE chat_groups SET owner = (SELECT user_id FROM group_members WHERE group_id = ?1 ORDER BY joined_at, rowid LIMIT 1) WHERE id = ?1 AND owner = ?2').bind(room.id, user.id),
      eventMessage(env, room, user.id, `${me} left the group`, now),
    ]);
    return { ok: true };
  },
};

// Entry point for /api/friends…, /api/rooms/…, /api/groups and /api/feed… (the caller has checked the session).
export async function handleSocial(env, request, url, user, now = Date.now()) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', 'friends' | 'rooms' | 'groups' | 'feed', …]
  let result;
  const flat = { friends: friendsRoutes, groups: groupRoutes, feed: feedRoutes }[parts[1]];
  if (flat) {
    const route = flat[`${request.method} ${parts[2] || ''}`];
    if (!route || parts.length > 3) throw new HttpError(404, 'Not found');
    result = await route(env, request, url, user, now);
  } else {
    if (parts.length < 3 || parts.length > 4) throw new HttpError(404, 'Not found');
    const route = roomRoutes[`${request.method} ${parts[3] || ''}`];
    if (!route) throw new HttpError(404, 'Not found');
    result = await route(env, request, url, user, now, await roomFor(env, parts[2], user.id));
  }
  return result instanceof Response ? result : json(result);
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
    // Groups: their messages and membership go; a group left empty goes too.
    env.DB.prepare('DELETE FROM group_messages WHERE sender = ?').bind(userId),
    env.DB.prepare('DELETE FROM group_members WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM group_messages WHERE room_id NOT IN (SELECT group_id FROM group_members)'),
    env.DB.prepare('DELETE FROM chat_groups WHERE id NOT IN (SELECT group_id FROM group_members)'),
    ...deleteFeedStatements(env, userId),
  ];
}
