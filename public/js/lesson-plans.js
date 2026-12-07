// Lesson plans made from your own mistakes. Every message the coach corrects already says what
// went wrong ({ wrong, fix, why, kind }). In the background, while you practise and overnight,
// those corrections are gathered, grouped into a few themes (le or la, verb endings, sayings…)
// and turned into a short plan: what the pattern is, the sentences where it caught you, and a
// handful of cards that make you produce it again until it sticks.
//
// Pure functions, shared by the app (lesson-plan-store.js, the plan page) and the Worker
// (src/lesson-plan.js: the overnight job and the AI polish). Tested in tests/lesson-plans.test.js.
//
// A plan is built without AI first, from the corrections alone, so everyone gets one. When the
// AI is available (trial or Pro), one small Haiku call names the themes, writes a one-line rule
// and memory hook for each, and adds a few fresh sentences that use the same pattern.

import { cleanIssues, isTextingOnly } from './tips.js';
import { normalize } from './answer.js';

export const PREFIX = 'lp.'; // card ids: lp.<plan id>.<n>
export const MAX_PLANS = 6; // kept in your progress (newest first)
export const MAX_THEMES = 3;
export const MAX_EXAMPLES = 3; // your own sentences shown per theme
export const MAX_DRILLS = 3; // fresh sentences per theme (AI)
export const LOOKBACK_DAYS = 14;
const DAY = 86_400_000;

// When a new plan may be built. In the background while you practise: once enough new mistakes
// have piled up. Overnight (the hourly job, once you've been away a few hours): with fewer.
export const RULES = {
  practice: { minNew: 5, gapHours: 8 },
  night: { minNew: 3, gapHours: 16 },
};

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (Number.isFinite(v) ? v : 0);
const fold = (s) => normalize(String(s ?? ''));
// Capitals and accents off, one character for one, so positions still line up.
const byChar = (s) => String(s).split('').map((c) => (c === '’' ? "'" : c.normalize('NFD')[0].toLowerCase())).join('');
const toks = (s) => fold(s).split(/[\s'’\-]+/).filter(Boolean);

// --- The themes -------------------------------------------------------------------------------------
// Each theme has a plain name and a rule, used as they are when the AI isn't there to word them.

export const THEMES = {
  gender: { name: 'Le or la?', rule: 'Every noun is masculine or feminine, and the small word in front has to match: le portable, la personne.', icon: 'target' },
  agree: { name: 'Endings that agree', rule: 'Adjectives and past participles take -e for feminine and -s for plural to match their noun.', icon: 'target' },
  verb: { name: 'Verb endings', rule: 'The ending changes with who is doing it and when. Find the subject, then pick its ending.', icon: 'practice' },
  phrase: { name: 'Sayings and set phrases', rule: 'Some things are said one fixed way. Learn the whole phrase as a block, not word by word.', icon: 'sparkle' },
  word: { name: 'The right word', rule: 'Some French words look like English ones but mean something else. Learn the word French people use.', icon: 'library' },
  spelling: { name: 'Spelling and accents', rule: 'Accents and silent letters change the word. Look closely, then write it once from memory.', icon: 'eye' },
  order: { name: 'Word order', rule: 'Small words like y, en, le and lui sit before the verb, except in a positive command.', icon: 'practice' },
  register: { name: 'Right for the moment', rule: 'Match the register: tu and texting French with friends, vous and full forms with strangers and at work.', icon: 'coach' },
  english: { name: 'Say it in French', rule: 'The bits you reached for in English, so next time the French comes first.', icon: 'coach' },
  grammar: { name: 'Building the sentence', rule: 'The small pieces that hold a French sentence together: c’est, de, à, que and friends.', icon: 'eye' },
};
export const THEME_KEYS = Object.keys(THEMES);

// Little words that come in masculine / feminine / plural sets.
const DETS = [['un', 'une'], ['le', 'la', 'les', 'l'], ['mon', 'ma', 'mes'], ['ton', 'ta', 'tes'], ['son', 'sa', 'ses'], ['ce', 'cet', 'cette', 'ces'], ['du', 'de', 'des', 'de la', 'd'], ['au', 'a la', 'aux'], ['notre', 'nos'], ['votre', 'vos'], ['leur', 'leurs'], ['quel', 'quelle', 'quels', 'quelles'], ['aucun', 'aucune'], ['tout', 'toute', 'tous', 'toutes']];
const inSet = (a, b) => DETS.some((s) => s.includes(a) && s.includes(b));
const VERB_END = /(er|ir|re|e|es|ent|ons|ez|ais|ait|aient|ions|iez|ai|as|a|ont|is|it|issons|issez|issent|u|ue|us|ues|i|ie|ies|é|ée|és|ées|erai|eras|era|erons|erez|eront|erais|erait|eraient)$/;
const stemOf = (w) => w.replace(VERB_END, '');

// Which theme a correction belongs to.
export function themeOf(issue) {
  const kind = issue?.kind;
  if (kind === 'english') return 'english';
  if (kind === 'tone') return 'register';
  const w = toks(issue?.wrong);
  const f = toks(issue?.fix);
  if (!w.length || !f.length) return kind === 'spelling' ? 'spelling' : kind === 'vocabulary' ? 'word' : 'grammar';

  // Same words, other order.
  if (w.length === f.length && w.length > 1 && [...w].sort().join(' ') === [...f].sort().join(' ') && w.join(' ') !== f.join(' ')) return 'order';

  // One word differs, the rest is the same.
  if (w.length === f.length) {
    const diff = w.map((x, i) => [x, f[i]]).filter(([x, y]) => x !== y);
    if (diff.length === 1) {
      const [a, b] = diff[0];
      if (inSet(a, b)) return 'gender';
      if (b === `${a}e` || b === `${a}s` || a === `${b}e` || a === `${b}s` || b === `${a}es` || a === `${b}es`) return 'agree';
      if (a.length > 2 && b.length > 2 && stemOf(a) === stemOf(b) && stemOf(a).length >= 2 && VERB_END.test(a) && VERB_END.test(b)) return 'verb';
      if (kind === 'spelling' || levenshteinSmall(a, b)) return kind === 'vocabulary' ? 'word' : 'spelling';
      return kind === 'vocabulary' ? 'word' : 'grammar';
    }
  }
  if (f.length >= 3 && kind === 'vocabulary') return 'phrase';
  if (kind === 'vocabulary') return f.length >= 2 && w.length >= 2 ? 'phrase' : 'word';
  if (kind === 'spelling') return 'spelling';
  return 'grammar';
}

// Two words a letter or two apart (statu / statut, tres / très).
function levenshteinSmall(a, b) {
  if (Math.abs(a.length - b.length) > 2) return false;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n] <= 2;
}

// --- Gathering the mistakes -------------------------------------------------------------------------

// One correction, as kept for a plan: what you wrote, the fix, why, and the sentence it was in.
export function mistake(issue, text, at, src) {
  const [clean] = cleanIssues([issue]);
  if (!clean || isTextingOnly(clean)) return null;
  const sentence = sentenceAround(String(text ?? ''), clean.wrong);
  return { wrong: clean.wrong, fix: clean.fix, why: clean.why, kind: clean.kind, text: sentence, at: num(at), src: src || 'chat', theme: themeOf(clean) };
}

// The sentence of a message that holds the mistake (the whole message if it's short).
export function sentenceAround(text, wrong) {
  const t = clip(text, 600);
  if (t.length <= 160) return t;
  const at = fold(t).indexOf(fold(wrong));
  const parts = t.split(/(?<=[.!?…])\s+/);
  let pos = 0;
  for (const p of parts) {
    if (at >= pos && at < pos + p.length + 1) return clip(p, 200);
    pos += p.length + 1;
  }
  return clip(t, 200);
}

// Corrections from your chats with the AI partners (kept in your progress).
export function chatMistakes(state, since = 0) {
  const out = [];
  const take = (messages, fallbackAt) => {
    if (!Array.isArray(messages)) return;
    for (const m of messages) {
      if (!isObj(m) || m.role !== 'user' || !m.fb?.feedback) continue;
      const at = num(m.at) || num(fallbackAt);
      if (at && at <= since) continue;
      for (const i of Array.isArray(m.fb.feedback.issues) ? m.fb.feedback.issues : []) {
        const x = mistake(i, m.text, at, 'partner');
        if (x) out.push(x);
      }
    }
  };
  for (const c of Object.values(isObj(state?.chats) ? state.chats : {})) take(c?.messages, c?.startedAt);
  for (const c of Array.isArray(state?.conversations) ? state.conversations : []) take(c?.messages, c?.endedAt);
  return out;
}

// Corrections from your messages to friends and groups (rows from D1: text, original_text,
// coach JSON, created_at). Both the first version of a rewritten message and the current one count.
export function friendMistakes(rows, since = 0) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const at = num(r?.edited_at) || num(r?.created_at);
    if (at <= since) continue;
    let coach = r?.coach;
    if (typeof coach === 'string') {
      try {
        coach = JSON.parse(coach);
      } catch {
        coach = null;
      }
    }
    if (!isObj(coach)) continue;
    for (const i of coach.feedback?.issues || []) {
      const x = mistake(i, r.text, at, 'friend');
      if (x) out.push(x);
    }
    if (r.original_text) for (const i of coach.was?.issues || []) {
      const x = mistake(i, r.original_text, num(r.created_at) || at, 'friend');
      if (x) out.push(x);
    }
  }
  return out;
}

// The same slip made twice counts twice (that's the point), but the same message isn't counted
// twice when it came from two places.
export function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const m of list.filter(Boolean).sort((a, b) => b.at - a.at)) {
    const k = `${fold(m.wrong)}|${fold(m.fix)}|${fold(m.text)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(m);
  }
  return out;
}

// --- When to build ----------------------------------------------------------------------------------

export const latestPlan = (plans) => (Array.isArray(plans) && plans.length ? [...plans].sort((a, b) => num(b.at) - num(a.at))[0] : null);

// The point up to which mistakes have already been turned into a plan.
export const coveredUpTo = (plans) => num(latestPlan(plans)?.upTo);

// Should a new plan be built now? `mode` is 'practice' (the app, in the background) or 'night'
// (the hourly job, once you've been away a while).
export function tooSoon(plans, { now = Date.now(), mode = 'practice' } = {}) {
  const last = latestPlan(plans);
  return !!last && now - num(last.at) < (RULES[mode] || RULES.practice).gapHours * 3_600_000;
}

export function shouldBuild(plans, mistakes, { now = Date.now(), mode = 'practice' } = {}) {
  const rule = RULES[mode] || RULES.practice;
  if (tooSoon(plans, { now, mode })) return false;
  const upTo = coveredUpTo(plans);
  const fresh = mistakes.filter((m) => m.at > upTo && m.at > now - LOOKBACK_DAYS * DAY);
  return fresh.length >= rule.minNew;
}

// --- Building a plan --------------------------------------------------------------------------------

// The corrected sentence: the mistake swapped for its fix, matching the original's capital.
export function applyFix(text, wrong, fix) {
  const t = String(text ?? '');
  let at = t.indexOf(wrong);
  if (at < 0) at = byChar(t).indexOf(byChar(wrong)); // ignoring capitals and accents, same positions
  if (at < 0 || !wrong) return null;
  let f = fix;
  if (at === 0 && /^\p{Lu}/u.test(t) && f) f = f[0].toUpperCase() + f.slice(1);
  return t.slice(0, at) + f + t.slice(at + wrong.length);
}

// Themes from a list of mistakes: how often each came up and how recently, strongest first.
export function groupThemes(mistakes, { now = Date.now() } = {}) {
  const by = new Map();
  for (const m of mistakes) {
    const key = THEMES[m.theme] ? m.theme : themeOf(m);
    if (!by.has(key)) by.set(key, { key, count: 0, last: 0, examples: [] });
    const t = by.get(key);
    t.count++;
    t.last = Math.max(t.last, m.at);
    // One example per distinct fix.
    if (!t.examples.some((e) => fold(e.wrong) === fold(m.wrong) && fold(e.fix) === fold(m.fix))) t.examples.push(m);
  }
  const score = (t) => t.count + Math.max(0, 2 - (now - t.last) / (3 * DAY)) + (t.examples.length > 1 ? 1 : 0);
  return [...by.values()].sort((a, b) => score(b) - score(a) || b.last - a.last);
}

const planIdFor = (now) => new Date(now).toISOString().replace(/[-:T]/g, '').slice(0, 12); // yyyymmddhhmm (UTC)

// A plan from the mistakes alone (no AI). `by` says how it was made: 'night' or 'practice'.
export function draftPlan(mistakes, { now = Date.now(), by = 'practice', plans = [] } = {}) {
  const upTo = coveredUpTo(plans);
  const recent = dedupe(mistakes).filter((m) => m.at > now - LOOKBACK_DAYS * DAY);
  const fresh = recent.filter((m) => m.at > upTo);
  if (!fresh.length) return null;
  // Fresh mistakes lead; older ones from the last two weeks back up a theme that keeps coming back.
  const themes = groupThemes(fresh, { now })
    .slice(0, MAX_THEMES)
    .map((t) => {
      const again = recent.filter((m) => m.at <= upTo && (THEMES[m.theme] ? m.theme : themeOf(m)) === t.key).length;
      return {
        key: t.key,
        name: THEMES[t.key].name,
        rule: THEMES[t.key].rule,
        hook: '',
        count: t.count,
        again,
        examples: t.examples.slice(0, MAX_EXAMPLES).map(({ wrong, fix, why, text, src, at }) => ({ wrong, fix, why, text, src, at, right: applyFix(text, wrong, fix) || '' })),
        drills: [],
      };
    });
  const id = planIdFor(now);
  return {
    id,
    at: now,
    by,
    upTo: Math.max(...fresh.map((m) => m.at)),
    from: fresh.length,
    title: titleFor(themes),
    intro: '',
    ai: false,
    themes,
  };
}

export function titleFor(themes) {
  const names = themes.map((t) => t.name.replace(/\?$/, ''));
  if (names.length <= 1) return names[0] || 'Your lesson plan';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1].toLowerCase()}`;
}

// --- The AI's polish, checked ------------------------------------------------------------------------

// What the AI is shown: just the corrections, never anything else from your chats.
export function aiBrief(plan, { level = 'B1', native = 'English' } = {}) {
  return {
    level,
    native,
    themes: plan.themes.map((t) => ({ key: t.key, label: THEMES[t.key].name, mistakes: t.examples.map((e) => ({ wrote: e.wrong, fix: e.fix, sentence: e.text })) })),
  };
}

// Merge the AI's answer into the draft, keeping only what fits: themes it was given, short text,
// fresh sentences in French with an English prompt. Anything odd is dropped, never shown.
export function applyAi(plan, ai) {
  if (!plan || !isObj(ai)) return plan;
  const byKey = new Map((Array.isArray(ai.themes) ? ai.themes : []).filter(isObj).map((t) => [t.key, t]));
  let used = false;
  const themes = plan.themes.map((t) => {
    const a = byKey.get(t.key);
    if (!a) return t;
    used = true;
    const drills = (Array.isArray(a.drills) ? a.drills : [])
      .filter(isObj)
      .map((d) => ({ en: clip(d.en, 160), fr: clip(d.fr, 160), note: clip(d.note, 140) }))
      .filter((d) => d.en && d.fr && d.fr !== d.en)
      .slice(0, MAX_DRILLS);
    return { ...t, name: clip(a.name, 48) || t.name, rule: clip(a.rule, 220) || t.rule, hook: clip(a.hook, 160), drills };
  });
  if (!used) return plan;
  return { ...plan, themes, title: clip(ai.title, 70) || plan.title, intro: clip(ai.intro, 220), ai: true };
}

// --- Stored plans -------------------------------------------------------------------------------------

// A plan as it may be stored and synced: known shapes, capped lengths.
export function cleanPlan(p) {
  if (!isObj(p) || typeof p.id !== 'string' || !/^\d{12}$/.test(p.id)) return null;
  const ex = (e) => ({ wrong: clip(e?.wrong, 120), fix: clip(e?.fix, 120), why: clip(e?.why, 200), text: clip(e?.text, 200), right: clip(e?.right, 220), src: e?.src === 'friend' ? 'friend' : 'partner', at: num(e?.at) });
  const themes = (Array.isArray(p.themes) ? p.themes : [])
    .filter((t) => isObj(t) && THEMES[t.key])
    .slice(0, MAX_THEMES)
    .map((t) => ({
      key: t.key,
      name: clip(t.name, 48) || THEMES[t.key].name,
      rule: clip(t.rule, 220) || THEMES[t.key].rule,
      hook: clip(t.hook, 160),
      count: Math.max(0, Math.min(999, Math.round(num(t.count)))),
      again: Math.max(0, Math.min(999, Math.round(num(t.again)))),
      examples: (Array.isArray(t.examples) ? t.examples : []).slice(0, MAX_EXAMPLES).map(ex).filter((e) => e.wrong && e.fix),
      drills: (Array.isArray(t.drills) ? t.drills : []).slice(0, MAX_DRILLS).filter(isObj).map((d) => ({ en: clip(d.en, 160), fr: clip(d.fr, 160), note: clip(d.note, 140) })).filter((d) => d.en && d.fr),
    }));
  if (!themes.length) return null;
  return {
    id: p.id,
    at: num(p.at),
    by: p.by === 'night' ? 'night' : 'practice',
    upTo: num(p.upTo),
    from: Math.max(0, Math.round(num(p.from))),
    title: clip(p.title, 70) || titleFor(themes),
    intro: clip(p.intro, 220),
    ai: !!p.ai,
    themes,
  };
}

export const cleanPlans = (list) => (Array.isArray(list) ? list.map(cleanPlan).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, MAX_PLANS) : []);

// --- Practising a plan ---------------------------------------------------------------------------------

// The cards of a plan. Your own sentences come back as "say it like you would now" (the rewrite
// card: front is what you wrote, back the fixed sentence); the AI's fresh sentences as "say it in
// French" from the English. Ids are stable, so the schedule syncs with your other cards.
export function planItems(plan) {
  if (!plan) return [];
  const out = [];
  plan.themes.forEach((t, ti) => {
    t.examples.forEach((e, k) => {
      if (!e.right || fold(e.right) === fold(e.text)) return;
      const start = e.text.indexOf(e.wrong);
      out.push({
        id: `${PREFIX}${plan.id}.${ti}${k}`,
        kind: 'rewrite',
        plan: plan.id,
        theme: t.key,
        themeName: t.name,
        fr: e.right,
        en: '',
        original: e.text,
        fixes: [{ wrong: e.wrong, fix: e.fix, why: e.why, kind: t.key === 'english' ? 'english' : t.key === 'register' ? 'tone' : t.key === 'spelling' ? 'spelling' : ['word', 'phrase'].includes(t.key) ? 'vocabulary' : 'grammar', ...(start >= 0 ? { start, end: start + e.wrong.length } : {}) }],
        firstPct: null,
        to: null,
        at: e.at || plan.at,
        reg: 'cour',
        ex: null,
        note: t.name,
      });
    });
    t.drills.forEach((d, k) => {
      out.push({ id: `${PREFIX}${plan.id}.${ti}d${k}`, kind: 'plan', plan: plan.id, theme: t.key, themeName: t.name, fr: d.fr, en: d.en, reg: 'cour', ex: null, note: d.note || t.rule });
    });
  });
  return out;
}

export const isPlanId = (id) => typeof id === 'string' && id.startsWith(PREFIX);
export const planIdOf = (cardId) => (isPlanId(cardId) ? cardId.slice(PREFIX.length, PREFIX.length + 12) : null);

// How far through a plan you are: cards seen at least once, of all its cards.
export function planProgress(plan, cards = {}) {
  const items = planItems(plan);
  const done = items.filter((i) => cards[i.id]?.last != null).length;
  return { done, total: items.length, finished: items.length > 0 && done >= items.length };
}
