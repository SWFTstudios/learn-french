// Friends' activity and word lists.
//
// When a learner syncs, recordSocialProgress() (called from sync.js) compares their new
// progress summary with the previous one and adds what changed to the activity feed (XP
// gained, new words known, a new level, a streak milestone), and keeps the list of words
// their friends can browse. Both only while they share: turning sharing off deletes them.
//
//   GET  /api/feed?today=…[&room=<friend room>]   your activity and your friends' (or one friend's)
//   POST /api/feed/cheer { id, on }               cheer a friend's activity item (or take it back)
//   GET  /api/rooms/<friend room>/words           that friend's words, if they share them (social.js)
//
// Privacy: an activity item is only ever shown to the learner and to people who are their
// friends right now, and only while they share their progress. Group members who aren't
// friends see none of it.

import { HttpError, readJson } from './http.js';
import { newId, sha256Hex } from './crypto.js';
import { summarizeProgress, sharedWords, sharesWords, progressEvents } from '../public/js/friend-progress.js';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MERGE_MS = 2 * 60 * 60 * 1000; // XP (and new words) within two hours add up to one item
const FEED_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const FEED_LIMIT = 80;

const parse = (raw, fallback) => {
  try {
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
};

const rowToSummary = (r) => r && { share: !!r.share, asOf: r.as_of, lastDay: r.last_day, run: r.run, best: r.best, level: r.level, week: parse(r.week, []), known: r.known };

// The summary row, the word list and the activity feed, after a sync.
export async function recordSocialProgress(env, userId, state, day, now) {
  const p = summarizeProgress(state, day);
  const shareWords = p.share && sharesWords(state);
  const prevRow = await env.DB.prepare('SELECT * FROM progress_summary WHERE user_id = ?').bind(userId).first();
  await env.DB.prepare(
    `INSERT INTO progress_summary (user_id, share, share_words, as_of, last_day, run, best, level, week, known, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET share = excluded.share, share_words = excluded.share_words, as_of = excluded.as_of, last_day = excluded.last_day,
       run = excluded.run, best = excluded.best, level = excluded.level, week = excluded.week, known = excluded.known, updated_at = excluded.updated_at`,
  ).bind(userId, p.share ? 1 : 0, shareWords ? 1 : 0, p.asOf, p.lastDay, p.run, p.best, p.level, JSON.stringify(p.week), p.known, now).run();

  if (!p.share) {
    // Sharing off: nothing about their progress stays where friends could see it.
    await env.DB.batch([env.DB.prepare('DELETE FROM activity WHERE user_id = ?').bind(userId), env.DB.prepare('DELETE FROM word_lists WHERE user_id = ?').bind(userId)]);
    return;
  }

  // The word list friends can browse (only written when it changed).
  const list = sharedWords(state);
  const prevList = await env.DB.prepare('SELECT words, hash FROM word_lists WHERE user_id = ?').bind(userId).first();
  const prevWords = prevList ? parse(prevList.words, []) : null;
  if (shareWords) {
    const text = JSON.stringify(list.words);
    const hash = await sha256Hex(text);
    if (prevList?.hash !== hash) {
      await env.DB.prepare(
        'INSERT INTO word_lists (user_id, words, total, hash, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET words = excluded.words, total = excluded.total, hash = excluded.hash, updated_at = excluded.updated_at',
      ).bind(userId, text, list.total, hash, now).run();
    }
  } else if (prevList) {
    await env.DB.prepare('DELETE FROM word_lists WHERE user_id = ?').bind(userId).run();
  }

  const events = progressEvents(rowToSummary(prevRow), p, { prevWords, nextWords: list.words });
  if (events.length) await addActivity(env, userId, events, now);
}

async function addActivity(env, userId, events, now) {
  const stmts = [env.DB.prepare('DELETE FROM activity WHERE user_id = ? AND updated_at < ?').bind(userId, now - KEEP_MS)];
  for (const e of events) {
    if (e.kind === 'xp' || e.kind === 'words') {
      // Add to the latest item of the same kind from the same day, if it's recent.
      const last = await env.DB.prepare('SELECT id, xp, detail FROM activity WHERE user_id = ? AND kind = ? AND day = ? AND updated_at > ? ORDER BY updated_at DESC LIMIT 1').bind(userId, e.kind, e.day, now - MERGE_MS).first();
      if (last) {
        if (e.kind === 'xp') stmts.push(env.DB.prepare('UPDATE activity SET xp = xp + ?, updated_at = ? WHERE id = ?').bind(e.xp, now, last.id));
        else {
          const d = parse(last.detail, {});
          const words = [...new Set([...(d.words || []), ...e.words])].slice(0, 12);
          stmts.push(env.DB.prepare('UPDATE activity SET detail = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify({ n: (Number(d.n) || 0) + e.n, words }), now, last.id));
        }
        continue;
      }
    }
    const detail = e.kind === 'words' ? { n: e.n, words: e.words } : e.kind === 'level' ? { level: e.level } : e.kind === 'streak' ? { days: e.days } : null;
    stmts.push(env.DB.prepare('INSERT INTO activity (id, user_id, kind, day, xp, detail, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(newId(), userId, e.kind, e.day, e.xp || 0, detail ? JSON.stringify(detail) : null, now, now));
  }
  await env.DB.batch(stmts);
}

// --- Routes -----------------------------------------------------------------------------------

const otherOf = (f, me) => (f.user_a === me ? f.user_b : f.user_a);

// The friend behind a 1:1 room, or a 404.
async function friendOfRoom(env, roomId, me) {
  const f = await env.DB.prepare('SELECT * FROM friendships WHERE id = ?').bind(String(roomId || '')).first();
  if (!f || (f.user_a !== me && f.user_b !== me)) throw new HttpError(404, 'no-room');
  return otherOf(f, me);
}

function shapeItem(r, cheeredBy) {
  const d = parse(r.detail, {}) || {};
  const item = {
    id: r.id,
    mine: !!r.mine,
    name: r.mine ? 'You' : r.name || 'A Parlons learner',
    room: r.room || null,
    kind: r.kind,
    day: r.day,
    at: r.updated_at,
    cheers: r.cheers || 0,
    cheered: !!r.cheered,
  };
  if (r.kind === 'xp') item.xp = r.xp;
  if (r.kind === 'words') Object.assign(item, { n: Number(d.n) || 0, words: r.share_words || r.mine ? (d.words || []).slice(0, 12) : [] });
  if (r.kind === 'level') item.level = d.level || null;
  if (r.kind === 'streak') item.days = Number(d.days) || 0;
  if (cheeredBy) item.cheeredBy = cheeredBy;
  return item;
}

export async function feed(env, url, user, now) {
  const me = user.id;
  const room = url.searchParams.get('room');
  const only = room ? await friendOfRoom(env, room, me) : null;
  const { results } = await env.DB.prepare(
    `SELECT a.*, p.display_name AS name, (a.user_id = ?1) AS mine, s.share_words, f.id AS room,
       (SELECT COUNT(*) FROM activity_cheers c WHERE c.activity_id = a.id) AS cheers,
       EXISTS (SELECT 1 FROM activity_cheers c WHERE c.activity_id = a.id AND c.user_id = ?1) AS cheered
     FROM activity a
     JOIN progress_summary s ON s.user_id = a.user_id AND s.share = 1
     LEFT JOIN friendships f ON (f.user_a = ?1 AND f.user_b = a.user_id) OR (f.user_b = ?1 AND f.user_a = a.user_id)
     LEFT JOIN profiles p ON p.user_id = a.user_id
     WHERE (a.user_id = ?1 OR f.id IS NOT NULL) AND a.updated_at > ?2 AND (?3 IS NULL OR a.user_id = ?3)
     ORDER BY a.updated_at DESC LIMIT ?4`,
  ).bind(me, now - FEED_DAYS_MS, only, FEED_LIMIT).all();
  const rows = results || [];
  // Who cheered your own items (their names only).
  const mineIds = rows.filter((r) => r.mine && r.cheers).map((r) => r.id);
  const by = new Map();
  if (mineIds.length) {
    const { results: cheers } = await env.DB.prepare(
      `SELECT c.activity_id, p.display_name AS name FROM activity_cheers c LEFT JOIN profiles p ON p.user_id = c.user_id WHERE c.activity_id IN (${mineIds.map(() => '?').join(',')}) ORDER BY c.created_at`,
    ).bind(...mineIds).all();
    for (const c of cheers || []) by.set(c.activity_id, [...(by.get(c.activity_id) || []), c.name || 'A friend']);
  }
  return { items: rows.map((r) => shapeItem(r, r.mine ? by.get(r.id) || [] : null)) };
}

export const feedRoutes = {
  async 'GET '(env, request, url, user, now) {
    return feed(env, url, user, now);
  },

  // Cheer a friend's activity (on: false takes it back). Only a friend's, and only while they share.
  async 'POST cheer'(env, request, url, user, now) {
    const { id, on = true } = await readJson(request, 1024);
    const a = await env.DB.prepare(
      `SELECT a.id, a.user_id FROM activity a JOIN progress_summary s ON s.user_id = a.user_id AND s.share = 1
       WHERE a.id = ?2 AND EXISTS (SELECT 1 FROM friendships f WHERE (f.user_a = ?1 AND f.user_b = a.user_id) OR (f.user_b = ?1 AND f.user_a = a.user_id))`,
    ).bind(user.id, String(id || '')).first();
    if (!a) throw new HttpError(404, 'no-activity');
    if (on) await env.DB.prepare('INSERT OR IGNORE INTO activity_cheers (activity_id, user_id, created_at) VALUES (?, ?, ?)').bind(a.id, user.id, now).run();
    else await env.DB.prepare('DELETE FROM activity_cheers WHERE activity_id = ? AND user_id = ?').bind(a.id, user.id).run();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM activity_cheers WHERE activity_id = ?').bind(a.id).first();
    return { id: a.id, cheered: !!on, cheers: n?.n || 0 };
  },
};

// A friend's words, for GET /api/rooms/<room>/words. Null when they don't share them.
export async function friendWords(env, friendId) {
  const row = await env.DB.prepare(
    'SELECT w.words, w.total, w.updated_at FROM word_lists w JOIN progress_summary s ON s.user_id = w.user_id AND s.share = 1 AND s.share_words = 1 WHERE w.user_id = ?',
  ).bind(friendId).first();
  if (!row) return { words: null, total: 0 };
  return { words: parse(row.words, []).map(([w, level, en, at]) => ({ w, level, en, at })), total: row.total, updatedAt: row.updated_at };
}

export function deleteFeedStatements(env, userId) {
  return [
    env.DB.prepare('DELETE FROM activity_cheers WHERE user_id = ? OR activity_id IN (SELECT id FROM activity WHERE user_id = ?)').bind(userId, userId),
    env.DB.prepare('DELETE FROM activity WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM word_lists WHERE user_id = ?').bind(userId),
  ];
}
