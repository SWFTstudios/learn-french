// Rules for scenes, shared by the app and the Worker (pure, no browser APIs, tested):
//   - which scene the Sprint plays next (level-aware, with "Made for you" scenes in turn)
//   - checking a personalised scene so it can be played exactly like a built-in one

import { PATTERNS } from './data/functions.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
export const CUSTOM_PREFIX = 'my.';
export const isCustomId = (id) => typeof id === 'string' && id.startsWith(CUSTOM_PREFIX);

// The learner's level as scene content knows it: C2 gets C1 scenes, anything unknown B2.
export const sceneLevel = (level) => (level === 'C2' ? 'C1' : LEVELS.includes(level) ? level : 'B2');

// --- Which scene next -----------------------------------------------------------------------

// Built-in scenes: unplayed ones at the learner's level first, then unplayed ones one level
// up (a stretch), then one level down (consolidation), then whichever of those three levels
// was played least recently. Further-away levels are only reached from the Library.
export function orderScenes(scenes, done = {}, level = 'B2') {
  const at = sceneLevel(level);
  const li = LEVELS.indexOf(at);
  const rank = (s) => {
    const d = LEVELS.indexOf(s.level) - li;
    return d === 0 ? 0 : d === 1 ? 1 : d === -1 ? 2 : 9;
  };
  const indexed = scenes.map((s, n) => ({ s, n, r: rank(s) }));
  const near = indexed.filter((x) => x.r < 9);
  const pool = near.length ? near : indexed;
  const unplayed = pool.filter((x) => !done[x.s.id]).sort((a, b) => a.r - b.r || a.n - b.n);
  const played = pool.filter((x) => done[x.s.id]).sort((a, b) => (done[a.s.id]?.at || 0) - (done[b.s.id]?.at || 0) || a.r - b.r || a.n - b.n);
  return [...unplayed, ...played].map((x) => x.s);
}

// The Sprint's scene. Rule for "Made for you": if one is waiting (unplayed) and the last
// scene you finished was a built-in one (or you haven't finished any), it's next. So with
// personal scenes available, Sprints alternate: level scene, made for you, level scene…
export function pickScene(st, scenes, custom = []) {
  const done = st?.scenes || {};
  const waiting = custom.filter((s) => !done[s.id]);
  if (waiting.length) {
    const last = Object.entries(done).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0))[0];
    if (!last || !isCustomId(last[0])) return waiting[0];
  }
  return orderScenes(scenes, done, st?.settings?.level)[0] || scenes[0];
}

// --- Checking a personalised scene ------------------------------------------------------------

const PATTERN_IDS = new Set(PATTERNS.map((p) => p.id));
const KINDS = ['best', 'also', 'shift'];

// Plain one-line text: no control characters or markup brackets, whitespace collapsed, capped.
export function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  const t = v
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ')
    .replace(/[<>[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? '' : t;
}
const need = (v, max) => {
  const t = cleanText(v, max);
  if (!t) throw new Error('missing');
  return t;
};
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Returns a scene in exactly the built-in shape, or null if anything essential is missing or
// wrong. Unknown pattern ids are dropped; a scene with no real pattern left is rejected
// (patterns feed reviews and the follow-up chat challenge).
export function cleanScene(raw, { patternIds = PATTERN_IDS } = {}) {
  try {
    if (!raw || typeof raw !== 'object') return null;
    const options = (Array.isArray(raw.options) ? raw.options : []).slice(0, 5).map((o) => {
      if (!KINDS.includes(o?.kind)) throw new Error('kind');
      return { kind: o.kind, fr: need(o.fr, 160), en: need(o.en, 160), why: need(o.why, 200) };
    });
    if (options.length < 3) return null;
    if (options.filter((o) => o.kind === 'best').length !== 1 || !options.some((o) => o.kind === 'shift')) return null;
    if (new Set(options.map((o) => o.fr.toLowerCase())).size !== options.length) return null;
    const best = options.find((o) => o.kind === 'best');

    const answer = need(raw.contrast?.answer, 160);
    const hit = options.find((o) => same(o.fr, answer));
    if (!hit) return null;
    const contrast = { q: need(raw.contrast?.q, 160), answer: hit.fr };

    const you = raw.you === 'A' || raw.you === 'B' ? raw.you : null;
    if (!you) return null;
    const dialogue = (Array.isArray(raw.dialogue) ? raw.dialogue : []).slice(0, 6).map((l) => {
      const [who, fr, en] = Array.isArray(l) ? l : [l?.who, l?.fr, l?.en];
      if (who !== 'A' && who !== 'B') throw new Error('who');
      return [who, need(fr, 200), need(en, 200)];
    });
    if (dialogue.length < 2 || !dialogue.some(([who]) => who === you) || !dialogue.some(([who]) => who !== you)) return null;

    const transfer = (Array.isArray(raw.transfer) ? raw.transfer : []).slice(0, 3).map((t) => ({
      en: need(t?.en, 160),
      fr: need(t?.fr, 160),
      accept: (Array.isArray(t?.accept) ? t.accept : []).map((a) => cleanText(a, 160)).filter(Boolean).slice(0, 4),
    }));
    if (transfer.length < 2) return null;

    const patterns = [...new Set((Array.isArray(raw.patterns) ? raw.patterns : []).filter((id) => typeof id === 'string' && patternIds.has(id)))].slice(0, 5);
    if (!patterns.length) return null;

    return {
      level: sceneLevel(raw.level),
      title: need(raw.title, 60),
      en: need(raw.en, 80),
      place: need(raw.place, 80),
      situation: need(raw.situation, 240),
      say: { en: need(raw.say?.en, 160), fr: best.fr },
      options,
      contrast,
      dialogue,
      you,
      transfer,
      patterns,
      reason: cleanText(raw.reason, 120),
    };
  } catch {
    return null;
  }
}
