// Builds practice sessions: due reviews first, then a few new items, each turned
// into the exercise that fits how well you know it. Pure functions (tested).

import { ITEMS, ITEM_BY_ID, TRACK_BY_ID } from './content.js';
import { FUNCTIONS, FN_BY_ID } from './data/functions.js';
import { core } from './answer.js';
import { isDue } from './srs.js';

export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const sample = (arr, n, rand) => shuffle(arr, rand).slice(0, n);

// Finds the phrase inside its example so it can be blanked out.
export function clozeOf(item) {
  if (!item.ex?.fr) return null;
  const base = core(item.fr);
  if (base.length < 3) return null;
  // Elision: "Je doute que" appears as "Je doute qu'il…", "Ça te dirait de" as "d'aller".
  const forms = [base, base.replace(/ (que|de|je|le|la)$/i, (m, w) => ` ${w[0]}'`)];
  const hay = item.ex.fr.toLowerCase();
  for (const c of forms) {
    const idx = hay.indexOf(c.toLowerCase());
    if (idx >= 0) return { before: item.ex.fr.slice(0, idx), answer: item.ex.fr.slice(idx, idx + c.length), after: item.ex.fr.slice(idx + c.length) };
  }
  return null;
}

function meaningOptions(item, pool, rand) {
  // Distractors from other functions/sets so only one answer fits.
  const others = pool.filter((o) => o.id !== item.id && o.en && o.en !== item.en && (o.fn || o.set) !== (item.fn || item.set));
  return shuffle([item.en, ...sample(others, 3, rand).map((o) => o.en)], rand);
}

export function makeQuestion(item, type, { pool = ITEMS, rand = Math.random } = {}) {
  const q = { id: item.id, type, item };
  if (type === 'meaning') {
    q.options = meaningOptions(item, pool, rand);
    q.answer = item.en;
  } else if (type === 'function') {
    const wrong = sample(FUNCTIONS.filter((f) => f.id !== item.fn), 3, rand);
    q.options = shuffle([FN_BY_ID.get(item.fn), ...wrong], rand).map((f) => f.name);
    q.answer = FN_BY_ID.get(item.fn).name;
  } else if (type === 'cloze') {
    q.cloze = clozeOf(item);
    const others = pool.filter((o) => o.id !== item.id && o.kind === item.kind && (o.fn || o.set) !== (item.fn || item.set));
    q.options = shuffle([q.cloze.answer, ...sample(others, 3, rand).map((o) => core(o.fr))], rand);
    q.answer = q.cloze.answer;
  } else if (type === 'fill') {
    q.answer = item.fill;
  } else if (type === 'produce') {
    q.answer = item.fr;
  }
  return q;
}

// Which exercise to give a card, from how well it's known.
export function pickType(item, card, rand = Math.random) {
  if (item.kind === 'upgrade') return 'upgrade';
  if (item.kind === 'frame') return 'fill';
  const reps = card?.reps ?? 0;
  const canCloze = !!clozeOf(item);
  if (item.kind === 'mine') return reps >= 1 && item.en ? 'produce' : item.en ? 'meaning' : 'speak';
  if (reps === 0) {
    if (item.kind === 'pattern') return rand() < 0.5 ? 'function' : 'meaning';
    return 'meaning';
  }
  if (reps === 1) {
    const opts = ['meaning'];
    if (canCloze) opts.push('cloze', 'cloze');
    if (item.kind === 'pattern') opts.push('function');
    return opts[Math.floor(rand() * opts.length)];
  }
  const opts = ['produce', 'speak'];
  if (canCloze) opts.push('cloze');
  return opts[Math.floor(rand() * opts.length)];
}

// cards: { [id]: card }. extra: notebook items (kind "mine").
export function buildSession({ cards, track = null, extra = [], now = Date.now(), rand = Math.random, maxDue = 12, maxNew = 5, priorities = [] }) {
  const lookup = (id) => ITEM_BY_ID.get(id) || extra.find((e) => e.id === id);
  const pool = [...ITEMS, ...extra];

  // A card can exist before it was ever taught (e.g. a pattern met in chat): teach it first.
  const teach = (item, card) => {
    const q = makeQuestion(item, pickType(item, card, rand), { pool, rand });
    return !card || card.last == null ? [{ id: item.id, type: 'intro', item, isNew: true }, q] : [q];
  };

  if (track === 'adaptive') {
    return priorities
      .map(lookup)
      .filter(Boolean)
      .slice(0, maxDue)
      .flatMap((item) => teach(item, cards[item.id]));
  }

  const due = Object.values(cards)
    .filter((c) => isDue(c, now) && lookup(c.id))
    .sort((a, b) => Number(priorities.includes(b.id))-Number(priorities.includes(a.id)) || a.due - b.due)
    .slice(0, maxDue);

  let fresh = [];
  if (track) {
    const ids = track === 'notebook' ? extra.map((e) => e.id) : TRACK_BY_ID.get(track)?.ids || [];
    fresh = ids.filter((id) => !cards[id]).slice(0, maxNew).map(lookup).filter(Boolean);
  }

  const steps = [];
  for (const item of fresh) {
    steps.push({ id: item.id, type: 'intro', item, isNew: true });
    steps.push(makeQuestion(item, pickType(item, null, rand), { pool, rand }));
  }
  const reviews = due.map((c) => teach(lookup(c.id), c));
  // Interleave reviews between new items so each intro isn't followed by the next intro.
  const out = [];
  let r = 0;
  for (let i = 0; i < steps.length; i += 2) {
    out.push(steps[i], steps[i + 1]);
    if (r < reviews.length) out.push(...reviews[r++]);
  }
  for (; r < reviews.length; r++) out.push(...reviews[r]);
  return out;
}

export const TYPE_LABEL = {
  intro: 'New',
  meaning: 'What does it mean?',
  function: 'What is this phrase doing?',
  cloze: 'Complete the sentence',
  produce: 'Say it in French',
  speak: 'Say it out loud',
  upgrade: 'Say it better',
  fill: 'Fill the frame',
};
