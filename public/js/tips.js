// Language tips on a message: what the coach found wrong, the fix, and how much of the message
// was right. Both friends see them. Pure functions, shared by the Worker (which stores the coach's
// notes) and the app (which paints the bubbles); tested in tests/tips.test.js.
//
// The coach lists each mistake as { wrong, fix, why, kind }, where `wrong` is the exact words from
// the message. From that this module works out
//   · which of those really are in the message (so nothing is ever highlighted that isn't there),
//   · "% correct": the share of the message's words that aren't part of a mistake, held down when
//     the coach says the message was merely unnatural or needed fixing,
//   · a tint for the bubble: nothing for a clean message, warming from amber to red as more of the
//     message needed fixing.

export const MAX_ISSUES = 4;
export const MAX_EDITS = 5; // times one message can be rewritten (each is coached again)
export const ISSUE_KINDS = ['grammar', 'vocabulary', 'spelling', 'tone', 'english'];
export const KIND_LABEL = { grammar: 'Grammar', vocabulary: 'Word choice', spelling: 'Spelling', tone: 'Tone', english: 'In English' };

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// One character in, one character out (lower case, accents off, ’ → '), so a position found in the
// folded text is a position in the original. Same idea as highlight.js, kept here so this file
// has no dependencies.
const foldChar = (c) => (c === '’' ? "'" : c.normalize('NFD')[0].toLowerCase());
const fold = (s) => String(s).split('').map(foldChar).join(''); // by UTF-16 unit, so positions line up even around emoji

// --- Cleaning what the coach returns ---------------------------------------------------------------

// The coach's list of mistakes, made safe to store and show: plain short strings, a known kind,
// no "mistakes" that change nothing.
export function cleanIssues(list) {
  const out = [];
  for (const i of Array.isArray(list) ? list : []) {
    const wrong = clip(i?.wrong, 120);
    const fix = clip(i?.fix, 120);
    if (!wrong || wrong === fix) continue;
    out.push({ wrong, fix, why: clip(i?.why, 200), kind: ISSUE_KINDS.includes(i?.kind) ? i.kind : 'grammar' });
    if (out.length >= MAX_ISSUES) break;
  }
  return out;
}

// The coach's feedback as it is stored with a message.
export function cleanFeedback(fb) {
  const verdict = ['great', 'ok', 'fix'].includes(fb?.verdict) ? fb.verdict : 'ok';
  return { verdict, natural: clip(fb?.natural, 300), note: clip(fb?.note, 300), issues: verdict === 'great' ? [] : cleanIssues(fb?.issues) };
}

// --- Where the mistakes are -------------------------------------------------------------------------

// The issues that really occur in `text`, each with its place (start, end), in order and never
// overlapping. A mistake is found by its exact words first, then ignoring capitals and accents.
export function locateIssues(text, issues) {
  const src = String(text ?? '');
  const folded = fold(src);
  const taken = [];
  const free = (s, e) => !taken.some((t) => s < t.end && e > t.start);
  const out = [];
  for (const issue of cleanIssues(issues)) {
    const key = fold(issue.wrong);
    let at = src.indexOf(issue.wrong);
    let len = issue.wrong.length;
    if (at < 0 || !free(at, at + len)) {
      at = -1;
      for (let from = folded.indexOf(key); from >= 0; from = folded.indexOf(key, from + 1)) {
        if (free(from, from + key.length)) {
          at = from;
          len = key.length;
          break;
        }
      }
    }
    if (at < 0) continue;
    taken.push({ start: at, end: at + len });
    out.push({ ...issue, start: at, end: at + len });
  }
  return out.sort((a, b) => a.start - b.start);
}

// --- How much was right ------------------------------------------------------------------------------

const VERDICT_CAP = { great: 100, ok: 95, fix: 85 };
const VERDICT_FLOOR = { great: 100, ok: 70, fix: 0 }; // "understandable" never reads as mostly wrong, even in a very short message
const NO_DETAIL = { great: 100, ok: 90, fix: 60 }; // a verdict with no located mistakes (older messages too)

// { pct, issues } for a message and the coach's feedback on it. pct is 0–100.
export function gradeText(text, feedback) {
  const fb = cleanFeedback(feedback);
  if (fb.verdict === 'great') return { pct: 100, issues: [] };
  const issues = locateIssues(text, fb.issues);
  if (!issues.length) return { pct: NO_DETAIL[fb.verdict], issues };
  const words = [...String(text).matchAll(WORD)];
  if (!words.length) return { pct: NO_DETAIL[fb.verdict], issues };
  const wrong = words.filter((w) => issues.some((i) => w.index < i.end && w.index + w[0].length > i.start)).length;
  const pct = Math.round(100 * (1 - wrong / words.length));
  return { pct: Math.max(VERDICT_FLOOR[fb.verdict], Math.min(VERDICT_CAP[fb.verdict], pct)), issues };
}

// What a viewer is shown about a message: the notes, the places, and the percentage.
export function presentFeedback(text, feedback) {
  if (!feedback) return null;
  const fb = cleanFeedback(feedback);
  const { pct, issues } = gradeText(text, fb);
  return { verdict: fb.verdict, natural: fb.natural, note: fb.note, pct, issues };
}

// Short words for a percentage.
export const tipLabel = (pct) => (pct >= 98 ? 'Spot on' : pct >= 90 ? 'Nearly there' : pct >= 70 ? 'A few fixes' : pct >= 40 ? 'Worth a rewrite' : 'Needs another go');

// --- The bubble -------------------------------------------------------------------------------------

// The colour wash for a bubble, or null for a clean message: amber for "nearly", warming to red for
// "mostly wrong". `alpha` stays low on purpose: it is a hint, not an alarm.
export function tipTint(pct) {
  if (pct == null || !Number.isFinite(pct) || pct >= 98) return null;
  const heat = Math.min(1, (98 - Math.max(0, pct)) / 58); // 0 at 98%, 1 at 40% and below
  return { hue: Math.round(46 - 40 * heat), alpha: Math.round((0.1 + 0.3 * heat) * 100) / 100 };
}

// The inline style that carries a tint into the CSS ('' for none).
export function tipStyle(pct) {
  const t = tipTint(pct);
  return t ? `--tip-h:${t.hue};--tip-a:${t.alpha}` : '';
}

// A message cut into pieces, with the mistakes marked: [{ text, issue? }] where `issue` is the
// index into `issues` (from locateIssues).
export function markText(text, issues) {
  const src = String(text ?? '');
  const parts = [];
  let pos = 0;
  issues.forEach((issue, k) => {
    if (issue.start > pos) parts.push({ text: src.slice(pos, issue.start) });
    parts.push({ text: src.slice(issue.start, issue.end), issue: k });
    pos = issue.end;
  });
  if (pos < src.length) parts.push({ text: src.slice(pos) });
  return parts;
}
