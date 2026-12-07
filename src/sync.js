// Progress sync. The learner's whole progress document lives in R2 (one object per user);
// a small summary row in D1 makes it queryable. Two devices syncing at once can't overwrite
// each other: every write is conditional on the object not having changed since it was read.

import { HttpError, json, readJson } from './http.js';
import { mergeState, sanitizeState, canon, summarize } from '../public/js/merge.js';
import { utcDay } from './usage.js';
import { clientDay } from '../public/js/friend-progress.js';
import { recordSocialProgress } from './feed.js';

const MAX_BODY = 3 * 1024 * 1024;
const SNAPSHOTS_KEPT = 14;
const key = (userId) => `users/${userId}/state.json`;

async function readDoc(env, userId) {
  const obj = await env.PROGRESS.get(key(userId));
  if (!obj) return { etag: null, rev: 0, state: null };
  const doc = JSON.parse(await obj.text());
  return { etag: obj.etag, rev: doc.rev || 0, state: sanitizeState(doc.state) };
}

async function saveProfile(env, userId, state, rev, bytes, now) {
  const s = summarize(state);
  await env.DB.prepare(
    `INSERT INTO profiles (user_id, level, native_language, xp_total, cards_learned, vocab_size, state_rev, state_bytes, last_sync_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET level = excluded.level, native_language = excluded.native_language, xp_total = excluded.xp_total,
       cards_learned = excluded.cards_learned, vocab_size = excluded.vocab_size, state_rev = excluded.state_rev, state_bytes = excluded.state_bytes, last_sync_at = excluded.last_sync_at`,
  ).bind(userId, s.level, s.nativeLanguage, s.xpTotal, s.cardsLearned, s.vocabSize, rev, bytes, now).run();
}

// The small summary friends can see (if the learner shares it), the words they can browse and
// the activity feed. Worked out from the merged progress on every sync (src/feed.js), so
// friends never need the progress document itself.
export const saveProgressSummary = recordSocialProgress;

// A dated copy once a day, so a bad merge or accidental reset can always be undone.
async function snapshotDaily(env, userId, text, now) {
  const day = utcDay(now);
  const row = await env.DB.prepare('SELECT last_snapshot_day FROM profiles WHERE user_id = ?').bind(userId).first();
  if (row?.last_snapshot_day === day) return;
  await env.PROGRESS.put(`users/${userId}/snapshots/${day}.json`, text, { httpMetadata: { contentType: 'application/json' } });
  await env.DB.prepare('UPDATE profiles SET last_snapshot_day = ? WHERE user_id = ?').bind(day, userId).run();
  const list = await env.PROGRESS.list({ prefix: `users/${userId}/snapshots/` });
  const old = list.objects.map((o) => o.key).sort().slice(0, -SNAPSHOTS_KEPT);
  if (old.length) await env.PROGRESS.delete(old);
}

// Merge what the device sent into what's stored, save it, and hand back the result.
// `today` is the device's local day (YYYY-MM-DD), for the streak in the progress summary.
export async function pushState(env, userId, incoming, now = Date.now(), today) {
  const sent = sanitizeState(incoming);
  const day = clientDay(today, now);
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await readDoc(env, userId);
    const merged = cur.state ? mergeState(cur.state, sent) : sent;
    const unchangedOnServer = cur.state && canon(merged) === canon(cur.state);
    let rev = cur.rev;
    if (!unchangedOnServer) {
      rev = cur.rev + 1;
      const text = JSON.stringify({ rev, savedAt: now, state: merged });
      const written = await env.PROGRESS.put(key(userId), text, {
        httpMetadata: { contentType: 'application/json' },
        onlyIf: cur.etag ? { etagMatches: cur.etag } : { etagDoesNotMatch: '*' },
      });
      if (!written) continue; // another device wrote first: read again and re-merge
      await saveProfile(env, userId, merged, rev, text.length, now);
      await snapshotDaily(env, userId, text, now);
    } else {
      await env.DB.prepare('UPDATE profiles SET last_sync_at = ? WHERE user_id = ?').bind(now, userId).run();
    }
    await saveProgressSummary(env, userId, merged, day, now);
    // Only send the document back if the device is missing something the server has.
    const deviceIsBehind = canon(merged) !== canon(sent);
    return { rev, changed: deviceIsBehind, state: deviceIsBehind ? merged : undefined };
  }
  throw new HttpError(409, 'conflict');
}

// A background job adding to someone's progress (the overnight lesson plan): the same safe,
// conditional merge as a sync, but it doesn't count as them using the app (last_sync_at stays),
// so "away for a while" checks and practice reminders aren't fooled. Returns the new rev, or
// null when there's no stored progress to add to.
export async function addToState(env, userId, patch, now = Date.now()) {
  const sent = sanitizeState(patch);
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await readDoc(env, userId);
    if (!cur.state) return null;
    const merged = mergeState(cur.state, sent);
    if (canon(merged) === canon(cur.state)) return cur.rev;
    const rev = cur.rev + 1;
    const text = JSON.stringify({ rev, savedAt: now, state: merged });
    const written = await env.PROGRESS.put(key(userId), text, { httpMetadata: { contentType: 'application/json' }, onlyIf: { etagMatches: cur.etag } });
    if (!written) continue;
    await env.DB.prepare('UPDATE profiles SET state_rev = ?, state_bytes = ? WHERE user_id = ?').bind(rev, text.length, userId).run();
    return rev;
  }
  throw new HttpError(409, 'conflict');
}

export async function readState(env, userId) {
  return readDoc(env, userId);
}

export async function pullState(env, userId) {
  const cur = await readDoc(env, userId);
  return { rev: cur.rev, state: cur.state };
}

// Forget the stored progress (dated snapshots stay for 14 days in case it was a mistake).
export async function clearState(env, userId) {
  await env.PROGRESS.delete(key(userId));
  await env.DB.prepare('UPDATE profiles SET xp_total = 0, cards_learned = 0, vocab_size = 0, state_rev = 0, state_bytes = 0, last_sync_at = NULL WHERE user_id = ?').bind(userId).run();
  await env.DB.prepare('DELETE FROM progress_summary WHERE user_id = ?').bind(userId).run();
}

export async function handleSync(env, request, user, now = Date.now()) {
  if (!env.PROGRESS || !env.DB) throw new HttpError(503, 'off');
  if (request.method === 'GET') return json(await pullState(env, user.id));
  if (request.method === 'DELETE') {
    await clearState(env, user.id);
    return json({ ok: true });
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const { state, today } = await readJson(request, MAX_BODY);
  return json(await pushState(env, user.id, state, now, today));
}
