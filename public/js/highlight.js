// Highlights in a chat message: the conversation moves the coach spotted, and any phrase from
// the course or your notebook, as it appears. Course phrases are found on the device, instantly
// and without the AI, in your messages and your friend's, so you see what you're learning
// being used in real time. Pure apart from reading the course and your progress (tested).

import { PATTERNS, FN_BY_ID } from './data/functions.js';
import { variants } from './answer.js';
import { state } from './store.js';
import { esc, fr, frPlain, hueStyle } from './ui.js';

// Lower-case, accents off and ’ → ', one character for one character, so positions found in
// the folded text are positions in the original.
export const fold = (text) =>
  String(text)
    .split('')
    .map((c) => (c === '’' ? "'" : c.normalize('NFD')[0].toLowerCase()))
    .join('');

const isLetter = (c) => !!c && /[\p{L}\p{N}]/u.test(c);

// "Ça te dirait de… ?" → "ca te dirait de"; "Bah… / Ben…" → "bah", "ben"; "(qqn)" dropped.
function keysOf(frText) {
  const out = new Set();
  for (const v of variants(frText)) {
    for (const part of v.split('…')) {
      const k = fold(part.replace(/^[\s,.;:!?«»"]+|[\s,.;:!?«»"]+$/g, '')).trim();
      if (k.length >= 4 || (k.length >= 3 && /\s/.test(k))) out.add(k);
    }
  }
  return [...out];
}

let MATCHERS = null;
let notebookSize = -1;
function matchers() {
  if (MATCHERS && notebookSize === (state.notebook || []).length) return MATCHERS;
  const list = [];
  for (const p of PATTERNS) for (const key of keysOf(p.fr)) list.push({ key, id: p.id, fr: p.fr, en: p.en, fn: p.fn, from: 'course' });
  for (const n of state.notebook || []) for (const key of keysOf(n.fr)) list.push({ key, id: n.id, fr: n.fr, en: n.en, fn: n.fn || '', from: 'notebook' });
  // Longest first, so "je suis plutôt d'accord" wins over "plutôt".
  MATCHERS = list.sort((a, b) => b.key.length - a.key.length);
  notebookSize = (state.notebook || []).length;
  return MATCHERS;
}

// Spans to highlight in `text`. `moves` are the coach's [{ text, fn }] for this message; `errors` are
// the parts the coach found wrong ([{ start, end }], see tips.js). Errors come first, so a course
// phrase never hides one (and the one colour that means "look at this" is only ever used for them).
export function findSpans(text, moves = [], errors = []) {
  const src = String(text);
  const folded = fold(src);
  const spans = [];
  const free = (s, e) => !spans.some((x) => s < x.end && e > x.start);
  for (const e of errors || []) {
    if (Number.isInteger(e?.start) && Number.isInteger(e?.end) && e.end > e.start && e.end <= src.length && free(e.start, e.end)) spans.push({ start: e.start, end: e.end, kind: 'error', fix: e.fix });
  }
  for (const m of moves || []) {
    const at = m?.text ? src.indexOf(m.text) : -1;
    if (at >= 0 && FN_BY_ID.has(m.fn) && free(at, at + m.text.length)) spans.push({ start: at, end: at + m.text.length, fn: m.fn, kind: 'move' });
  }
  for (const m of matchers()) {
    let at = folded.indexOf(m.key);
    while (at >= 0) {
      const end = at + m.key.length;
      if (!isLetter(src[at - 1]) && !isLetter(src[end]) && free(at, end)) {
        spans.push({ start: at, end, fn: m.fn, kind: m.from, id: m.id, fr: m.fr, en: m.en, learning: m.from === 'notebook' || !!state.cards?.[m.id] });
      }
      at = folded.indexOf(m.key, end);
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

// When a mistake is only in a word's ending (parle → parles, allé → allée), just those letters are
// marked, with the missing ones shown faintly after them: { keep, wrong, add } or null.
export function endingFix(wrong, fix) {
  const w = String(wrong ?? '');
  const f = String(fix ?? '');
  if (!w || !f || /\s/.test(w) || /\s/.test(f) || w === f) return null;
  let p = 0;
  while (p < w.length && p < f.length && fold(w[p]) === fold(f[p]) && w[p].toLowerCase() === f[p].toLowerCase()) p++;
  if (p < 3 || w.length - p > 3 || f.length - p > 3) return null;
  // A letter only added (parle → parles): the last letter before it is the one to look at.
  const cut = p === w.length ? p - 1 : p;
  return { keep: w.slice(0, cut), wrong: w.slice(cut), add: f.slice(p) };
}

function errorHtml(text, fix) {
  const e = endingFix(text, fix);
  if (!e) return `<span class="tip-err">${frPlain(text)}</span>`;
  const add = e.add ? `<span class="tip-add" aria-label="add ${esc(e.add)}">${esc(e.add)}</span>` : '';
  return `<span class="tip-err-end">${frPlain(e.keep)}<span class="tip-end">${frPlain(e.wrong)}</span>${add}</span>`;
}

// The message as HTML with its highlights. Everything else still goes through fr() for the
// sentence anatomy.
export function highlightHtml(text, moves = [], errors = []) {
  const src = String(text);
  const spans = findSpans(src, moves, errors);
  if (!spans.length) return fr(src);
  let html = '';
  let pos = 0;
  spans.forEach((s, k) => {
    if (s.start > pos) html += fr(src.slice(pos, s.start));
    if (s.kind === 'error') {
      html += errorHtml(src.slice(s.start, s.end), s.fix);
      pos = s.end;
      return;
    }
    const f = FN_BY_ID.get(s.fn);
    const label = s.kind === 'move' ? `${f?.name || 'Conversation move'}` : `${s.learning ? 'You’re learning this' : 'From the course'}${s.en ? `: ${s.en}` : ''}`;
    html += `<mark class="mv hl-${s.kind}${s.learning ? ' learning' : ''}"${f ? ` style="${hueStyle(f.hue)}"` : ''} data-hl="${k}"${s.id ? ` data-id="${esc(s.id)}"` : ''} data-fn="${esc(s.fn || '')}" title="${esc(label)}" tabindex="0">${frPlain(src.slice(s.start, s.end))}</mark>`;
    pos = s.end;
  });
  if (pos < src.length) html += fr(src.slice(pos));
  return html;
}
