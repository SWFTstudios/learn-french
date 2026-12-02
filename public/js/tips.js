// Language tips on a message: what the coach found wrong, the fix, and how much of the message
// was right. Both friends see them. Pure functions, shared by the Worker (which stores the coach's
// notes) and the app (which paints the bubbles); tested in tests/tips.test.js.
//
// The coach lists each mistake as { wrong, fix, why, kind }, where `wrong` is the exact words from
// the message. From that this module works out
//   · which of those really are in the message (so nothing is ever highlighted that isn't there),
//   · "% correct": the share of the message's words that aren't part of a mistake, held down when
//     the coach says the message was merely unnatural or needed fixing,
//   · a colour for the bubble, the same scale for everyone: blue, green, yellow, orange, red as less
//     of the message was right.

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

// One colour scale for every bubble, whoever wrote it, running from cool (accurate) to hot:
// blue → green → yellow → orange → red. Each band holds its colour over a range of percentages and
// blends into the next, so a message at 94% is a blue-green and one at 66% an orange-yellow.
// [percentage, name, hue, saturation %, lightness %]
export const TIP_STOPS = [
  [100, 'blue', 228, 74, 56],
  [97, 'blue', 228, 74, 56],
  [91, 'green', 152, 52, 28],
  [86, 'green', 152, 52, 28],
  [78, 'yellow', 46, 86, 57],
  [72, 'yellow', 46, 86, 57],
  [62, 'orange', 24, 82, 53],
  [55, 'orange', 24, 82, 53],
  [40, 'red', 4, 66, 47],
  [0, 'red', 4, 66, 47],
];

const hslToRgb = (h, s, l) => {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
};
const luminance = (h, s, l) => {
  const [r, g, b] = hslToRgb(h, s, l).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Contrast of white or of the dark ink on a colour (for tests and for choosing the text).
export const contrastOn = (h, s, l) => {
  const L = luminance(h, s, l);
  return { light: 1.05 / (L + 0.05), dark: (L + 0.05) / 0.0568 };
};

// The colour for a percentage: { name, h, s, l, tone } where `tone` is the text that stays readable on
// it ('light' on blue, green and red; 'dark' on yellow and orange), or null when there is no score.
export function tipColor(pct) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const p = Math.max(0, Math.min(100, pct));
  let i = 0;
  while (i < TIP_STOPS.length - 2 && p < TIP_STOPS[i + 1][0]) i++;
  const [p1, n1, h1, s1, l1] = TIP_STOPS[i];
  const [p2, n2, h2, s2, l2] = TIP_STOPS[i + 1];
  const t = p1 === p2 ? 0 : (p1 - p) / (p1 - p2);
  const mix = (x, y) => Math.round((x + (y - x) * t) * 10) / 10;
  const h = mix(h1, h2);
  const s = mix(s1, s2);
  const l = mix(l1, l2);
  // Whichever of white and the dark ink reads better on it.
  const c = contrastOn(h, s, l);
  return { name: t < 0.5 ? n1 : n2, h, s, l, tone: c.dark > c.light ? 'dark' : 'light' };
}

// The inline style that gives a bubble its colour: a soft gradient from a slightly lighter, bluer
// shade to a slightly deeper, warmer one of the same colour ('' when there is no score).
export function tipStyle(pct) {
  const c = tipColor(pct);
  if (!c) return '';
  const hsl = (dh, dl) => `hsl(${Math.round(c.h + dh)} ${Math.round(c.s)}% ${Math.round(c.l + dl)}%)`;
  return `--tip-a:${hsl(6, 4)};--tip-b:${hsl(-7, -5)}`;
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
