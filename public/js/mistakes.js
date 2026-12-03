// What went wrong in a typed or spoken answer, in plain words: pure functions, no DOM,
// no AI (tested in tests/mistakes.test.js). Each note can point at a page in
// Library → How French works.

import { normalize, levenshtein, variants, reordered } from './answer.js';
import { conjugate, DRILL_VERBS, FAMILY, PERSONS } from './conjugate.js';

// Words with their accents kept for showing back; "vas-y" and "j'y" are two words.
const words = (text) =>
  String(text)
    .toLowerCase()
    .split(/[\s’'`\-]+/)
    .map((w) => ({ w: w.replace(/[^\p{L}\p{N}]/gu, ''), n: normalize(w) }))
    .filter((x) => x.n);

// "va" → [{ verb: 'aller', tense: 'present', i: 2 }, …]
let formIndex;
function forms() {
  if (formIndex) return formIndex;
  formIndex = new Map();
  for (const verb of new Set([...DRILL_VERBS, ...Object.keys(FAMILY)])) {
    for (const tense of ['present', 'imparfait', 'futur', 'conditionnel', 'subjonctif']) {
      PERSONS.forEach((_, i) => {
        const n = normalize(conjugate(verb, tense, i).split(/[\s']/).pop());
        if (!formIndex.has(n)) formIndex.set(n, []);
        formIndex.get(n).push({ verb, tense, i });
      });
    }
  }
  return formIndex;
}

function sameVerb(a, b) {
  const as = forms().get(a) || [];
  return (forms().get(b) || []).find((y) => as.some((x) => x.verb === y.verb));
}

const WHO = ['je', 'tu', 'il / elle / on', 'nous', 'vous', 'ils / elles'];
const LITTLE = [['un', 'une'], ['le', 'la', 'les'], ['mon', 'ma', 'mes'], ['ton', 'ta', 'tes'], ['son', 'sa', 'ses'], ['ce', 'cet', 'cette', 'ces'], ['du', 'de', 'des']];
const PRONOUNS = ['y', 'en', 'me', 'te', 'se', 'lui', 'leur'];

const close = (a, b) => a === b || !!sameVerb(a, b);

// A pronoun on the wrong side of its verb: "vas y" for "y va", or the other way round.
function pronounSwap(got, want) {
  for (const p of PRONOUNS) {
    for (let w = 0; w < want.length; w++) {
      if (want[w].n !== p) continue;
      for (const side of [1, -1]) {
        const verb = want[w + side];
        if (!verb || !forms().has(verb.n)) continue;
        const g = got.findIndex((x, k) => x.n === p && got[k - side] && close(got[k - side].n, verb.n));
        if (g < 0) continue;
        const pair = (list, a, b) => [list[Math.min(a, b)].w, list[Math.max(a, b)].w].join(' ');
        return { p, before: side === 1, verb, gotVerb: got[g - side], said: pair(got, g, g - side), meant: pair(want, w, w + side) };
      }
    }
  }
  return null;
}

// Exact words pair off first, then forms of the same verb, then near spellings.
function leftovers(got, want) {
  const g = [...got];
  const w = [...want];
  const pairs = [];
  const take = (test, keep) => {
    for (let i = 0; i < g.length; i++) {
      const j = w.findIndex((x) => test(g[i].n, x.n));
      if (j < 0) continue;
      if (keep) pairs.push([g[i], w[j]]);
      g.splice(i--, 1);
      w.splice(j, 1);
    }
  };
  take((a, b) => a === b, false);
  take((a, b) => !!sameVerb(a, b), true);
  take((a, b) => LITTLE.some((s) => s.includes(a) && s.includes(b)), true);
  take((a, b) => Math.min(a.length, b.length) > 2 && levenshtein(a, b) <= 2, true);
  return { pairs, extra: g, missing: w };
}

const quote = (list) => list.map((x) => `“${x.w}”`).join(', ');

function pairNote(g, w) {
  const verb = sameVerb(g.n, w.n);
  if (verb) {
    const here = (forms().get(w.n) || []).filter((f) => f.verb === verb.verb && f.tense === verb.tense);
    const who = [...new Set(here.map((f) => WHO[f.i]))].join(' or ');
    return {
      kind: 'verb',
      title: `Verb form: “${w.w}”, not “${g.w}”`,
      text: `Both come from ${verb.verb}. “${w.w}” is the form for ${who}. Check who is doing the action.`,
      lesson: `verb-${normalize(verb.verb)}`,
    };
  }
  if (LITTLE.some((s) => s.includes(g.n) && s.includes(w.n))) {
    return { kind: 'little', title: `Small word: “${w.w}”, not “${g.w}”`, text: 'It has to match the noun that follows: masculine, feminine or plural.', lesson: 'gender' };
  }
  return { kind: 'spelling', title: `Spelling: “${w.w}”`, text: `You wrote “${g.w}”.` };
}

// Returns up to three notes about how `input` differs from the closest accepted answer.
export function explain(input, accepted) {
  const typed = normalize(input);
  const targets = accepted.flatMap(variants);
  if (!typed || !targets.length || targets.some((t) => normalize(t) === typed)) return [];
  const target = targets.reduce((a, b) => (levenshtein(typed, normalize(b)) < levenshtein(typed, normalize(a)) ? b : a));
  const got = words(input);
  const want = words(target);
  const { pairs, extra, missing } = leftovers(got, want);
  if (extra.length + missing.length > Math.max(2, want.length / 2)) {
    return [{ kind: 'far', title: 'Quite different from the model', text: 'Compare the two, listen to the answer, then say it aloud once.' }];
  }

  const notes = [];
  const swap = pronounSwap(got, want);
  if (swap) {
    const command = swap.p === 'y' && swap.gotVerb.n === 'vas' && swap.before;
    notes.push({
      kind: 'order',
      title: `Word order: “${swap.meant}”, not “${swap.said}”`,
      text: swap.before
        ? `In statements and questions, “${swap.p}” goes before the verb.${command ? ' “Vas-y !” is a command: go ahead.' : ''}`
        : `In a positive command, “${swap.p}” goes after the verb, with a hyphen.`,
      tip: 'Saying or asking: pronoun, then verb. Telling someone to do it: verb, then pronoun.',
      lesson: 'pronoun-placement',
    });
  } else if (reordered(typed, normalize(target))) {
    notes.push({ kind: 'order', title: 'Word order', text: 'You have the right words in a different order. Compare them one by one.' });
  }
  notes.push(...pairs.map(([g, w]) => pairNote(g, w)));
  if (missing.length) notes.push({ kind: 'missing', title: `Missing: ${quote(missing)}`, text: 'Listen to the answer and notice where it goes.' });
  if (extra.length) notes.push({ kind: 'extra', title: `Not needed: ${quote(extra)}`, text: 'The sentence works without it.' });
  return notes.slice(0, 3);
}
