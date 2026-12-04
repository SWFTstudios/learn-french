// Language tips on a message: what the coach found wrong, the fix, and how much of the message
// was right. Both friends see them. Pure functions, shared by the Worker (which stores the coach's
// notes) and the app (which paints the bubbles); tested in tests/tips.test.js.
//
// The coach lists each mistake as { wrong, fix, why, kind }, where `wrong` is the exact words from
// the message. From that this module works out
//   · which of those really are in the message (so nothing is ever highlighted that isn't there),
//   · "% correct": the share of the message's words that aren't part of a mistake, held down when
//     the coach says the message was merely unnatural or needed fixing,
//   · a colour for a glow in the bubble's corner, the same scale for everyone: gold (100%), green,
//     blue easing to green, then amber, orange and red as less of the message was right.

export const MAX_ISSUES = 4;
export const MAX_EDITS = 5; // times one message can be rewritten (each is coached again)
export const ISSUE_KINDS = ['grammar', 'vocabulary', 'spelling', 'tone', 'english'];
export const KIND_LABEL = { grammar: 'Grammar', vocabulary: 'Word choice', spelling: 'Spelling', tone: 'Tone', english: 'In English' };
// What language the message was written in. "english" and "other" aren't graded at all: the tip
// shows how to say it in French instead of a percentage. "mixed" is graded, with the non-French
// words counted as the parts to fix.
export const LANGS = ['french', 'mixed', 'english', 'other'];
const UNGRADED = new Set(['english', 'other']);
export const isUngraded = (fb) => UNGRADED.has(fb?.language);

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
// `language` is only kept when it isn't French, so older notes keep their shape.
export function cleanFeedback(fb) {
  const language = LANGS.includes(fb?.language) ? fb.language : 'french';
  let verdict = ['great', 'ok', 'fix'].includes(fb?.verdict) ? fb.verdict : 'ok';
  if (UNGRADED.has(language)) verdict = 'fix'; // never "perfect", never quality XP
  else if (language === 'mixed' && verdict === 'great') verdict = 'ok';
  const out = { verdict, natural: clip(fb?.natural, 300), note: clip(fb?.note, 300), issues: verdict === 'great' || UNGRADED.has(language) ? [] : cleanIssues(fb?.issues) };
  if (language !== 'french') out.language = language;
  return out;
}

// --- Texting French ---------------------------------------------------------------------------------

// Texting abbreviations and spoken contractions, and what they stand for. A "mistake" whose fix only
// spells one of these out (mnt → maintenant, chais pas → je ne sais pas, t'es → tu es, y a → il y a)
// is not a mistake between people texting, so it is dropped. The coach is told the same; this catches
// it when it forgets. Keys are words with accents off and apostrophes split (p'tit → p + tit).
export const TEXTING = {
  mnt: 'maintenant', mtn: 'maintenant', maint: 'maintenant', bcp: 'beaucoup', stp: "s'il te plait", svp: "s'il vous plait",
  tkt: "t'inquiete pas", tqt: "t'inquiete pas", jsp: 'je sais pas', chais: 'je sais', chui: 'je suis', chuis: 'je suis', jsuis: 'je suis',
  jsais: 'je sais', jvais: 'je vais', jte: 'je te', jme: 'je me', jtm: "je t'aime", ya: 'il y a', yen: 'il y en', pk: 'pourquoi', pq: 'pourquoi', pkoi: 'pourquoi',
  pcq: 'parce que', pck: 'parce que', psk: 'parce que', prcq: 'parce que', dsl: 'desole desolee', slt: 'salut', cc: 'coucou', bjr: 'bonjour',
  bsr: 'bonsoir', auj: "aujourd'hui", ajd: "aujourd'hui", qqch: 'quelque chose', qqn: "quelqu'un", qq: 'quelque quelques', tt: 'tout tous toute toutes',
  tjrs: 'toujours', tjr: 'toujours', tlm: 'tout le monde', ds: 'dans', ms: 'mais', vs: 'vous', ns: 'nous', pr: 'pour', qd: 'quand', dc: 'donc',
  rdv: 'rendez-vous', cv: 'ca va', dac: "d'accord", dacc: "d'accord", ouais: 'oui', ouai: 'oui', nan: 'non', ptit: 'petit', ptite: 'petite',
  tit: 'petit', tite: 'petite', bb: 'bebe', ct: "c'etait", koi: 'quoi', ki: 'qui', kan: 'quand', c: 'ce cest c est', j: 'je', t: 'tu', m: 'me moi', s: 'se', p: '',
  ok: "d'accord", oki: "d'accord", mdr: '', ptdr: '', lol: '', xd: '',
};
const words = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const FILLERS = new Set(['ne', 'n']); // a dropped "ne" is spoken French

// Does this "fix" only spell out texting French (or put back a dropped "ne", or "il" in "y a")?
export function isTextingOnly(issue) {
  if (!issue || issue.kind === 'tone' || issue.kind === 'english') return false; // the wrong register is a real note
  const wrong = words(issue.wrong);
  const fix = words(issue.fix);
  if (!wrong.length) return false;
  const expand = (w) => (TEXTING[w] != null ? words(TEXTING[w]) : []);
  const allowed = new Set([...wrong, ...wrong.flatMap(expand), ...FILLERS]);
  if (wrong.some((w) => ['y', 'ya', 'faut', 'yen'].includes(w))) allowed.add('il');
  if (!fix.every((w) => allowed.has(w))) return false; // the fix adds something new: a real correction
  // …and every word they wrote is still there, as itself or spelled out.
  const has = new Set(fix);
  return wrong.every((w) => has.has(w) || expand(w).some((x) => has.has(x)) || TEXTING[w] === '') && fold(issue.wrong).replace(/\s+/g, ' ') !== fold(issue.fix).replace(/\s+/g, ' ');
}

// --- Not French at all -------------------------------------------------------------------------------

// Common English words that aren't also French words (so not "a", "on", "me", "son", "but"…).
const EN = new Set('the and you your yours i im i\'m is are was were what why how when where who would wouldn could couldn should shouldn they them their it its to of in with have has had been be being so already do does did don doesn didn can can\'t will won that this these those my we our not if for there about just like know think want going go really very because but yes no okay thanks thank please sorry ve ll re d isn aren wasn weren haven hasn hadn me him her his she he from at by an or as all any some more most much many other than then also only even still too here now out up down over again'.split(' ').filter((w) => !['me', 'an', 'as', 'but', 'more', 'or', 'on', 'he', 'd', 've', 'll', 're', 'i'].includes(w)));
const FR = new Set("je j tu il elle on nous vous ils elles le la les l un une des du de d et est c ce ca cest que qui qu pas ne n sa son mon ma mes ton ta tes en dans pour avec sur mais ou oui non tres bien moi toi suis es ai as sont etre avoir fait faire aller vais vas va au aux se s me m te t y quoi comment pourquoi quand aussi alors donc bon ben bah merci salut coucou mdr".split(' '));

// 'english' when a message is plainly written in English, else null. Only a clear case: three or
// more English words and next to no French.
export function looksEnglish(text) {
  const w = words(text);
  if (w.length < 3) return null;
  const en = w.filter((x) => EN.has(x)).length;
  const fr = w.filter((x) => FR.has(x)).length;
  return en >= 3 && en >= 3 * fr && en / w.length >= 0.3 ? 'english' : null;
}

// The coach's feedback on a message, settled before it is stored: texting French isn't a mistake
// (and a message whose only "mistakes" were texting French is perfect), a message in English isn't
// graded, and only mistakes that really are in the message are kept (without their places).
export function settleFeedback(text, raw) {
  const all = cleanIssues(raw?.issues);
  const kept = all.filter((i) => !isTextingOnly(i));
  let fb = cleanFeedback({ ...raw, issues: kept });
  if (!isUngraded(fb) && looksEnglish(text)) fb = cleanFeedback({ ...fb, language: 'english' });
  if (all.length && !kept.length && !fb.language && fb.verdict !== 'great') fb = cleanFeedback({ ...fb, verdict: 'great', natural: '' });
  fb.issues = locateIssues(text, fb.issues).map(({ start, end, ...issue }) => issue);
  return fb;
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
const MIXED_CAP = 90; // some of it wasn't French: never "nearly perfect"

// { pct, issues } for a message and the coach's feedback on it. pct is 0–100, or null when the
// message isn't in French (nothing to grade).
export function gradeText(text, feedback) {
  const fb = cleanFeedback(feedback);
  if (isUngraded(fb)) return { pct: null, issues: [] };
  if (fb.verdict === 'great') return { pct: 100, issues: [] };
  const cap = Math.min(VERDICT_CAP[fb.verdict], fb.language === 'mixed' ? MIXED_CAP : 100);
  const issues = locateIssues(text, fb.issues);
  if (!issues.length) return { pct: Math.min(cap, NO_DETAIL[fb.verdict]), issues };
  const words = [...String(text).matchAll(WORD)];
  if (!words.length) return { pct: Math.min(cap, NO_DETAIL[fb.verdict]), issues };
  const wrong = words.filter((w) => issues.some((i) => w.index < i.end && w.index + w[0].length > i.start)).length;
  const pct = Math.round(100 * (1 - wrong / words.length));
  return { pct: Math.max(Math.min(cap, VERDICT_FLOOR[fb.verdict]), Math.min(cap, pct)), issues };
}

// What a viewer is shown about a message: the notes, the places, and the percentage. Notes stored
// before the coach told languages apart are checked here too, so an English message never shows
// as "100% Spot on".
export function presentFeedback(text, feedback) {
  if (!feedback) return null;
  let fb = cleanFeedback(feedback);
  if (!isUngraded(fb) && looksEnglish(text)) fb = cleanFeedback({ ...fb, language: 'english' });
  const { pct, issues } = gradeText(text, fb);
  return { verdict: fb.verdict, natural: fb.natural, note: fb.note, pct, issues, ...(fb.language ? { language: fb.language } : {}) };
}

// Short words for a percentage (null: not in French, so not graded).
export const tipLabel = (pct) => (pct == null ? 'Not graded' : pct >= 98 ? 'Spot on' : pct >= 90 ? 'Nearly there' : pct >= 70 ? 'A few fixes' : pct >= 40 ? 'Worth a rewrite' : 'Needs another go');
export const LANG_LABEL = { english: 'You wrote this in English', other: 'This isn’t in French', mixed: 'Part of it isn’t French' };

// --- The bubble -------------------------------------------------------------------------------------

// One colour scale for every bubble, whoever wrote it. It is the colour of a soft glow in the bubble's
// corner, of the percentage and of its bar, like the glows on the app's cards:
//   gold    100%: a perfect message (it also shimmers, gets a gold edge and bonus XP)
//   green   97 to 99%
//   teal, blue   77 to 96%: blue at 77, easing towards green as it nears 97
//   amber, orange, red   under 77%: the less of the message was right, the hotter
// The steps at 77, 97 and 100 are hard, so each threshold is visible; inside a band the colour blends.
// [percentage, name, red, green, blue]
export const TIP_STOPS = [
  [100, 'gold', 233, 187, 85],
  [99.9, 'green', 60, 207, 134],
  [97, 'green', 60, 207, 134],
  [96.9, 'teal', 63, 198, 168],
  [88, 'blue', 79, 179, 224],
  [77, 'blue', 107, 140, 255],
  [76.9, 'amber', 242, 194, 90],
  [64, 'amber', 246, 169, 72],
  [52, 'orange', 255, 138, 76],
  [40, 'red', 255, 95, 87],
  [0, 'red', 255, 95, 87],
];

// 100%: the glittering gold.
export const isGold = (pct) => Number.isFinite(pct) && pct >= 100;

// A perfect message: the coach found nothing to fix (it also earns bonus XP, see xp.js).
export const PERFECT_PCT = 98;
export const isPerfect = (pct) => Number.isFinite(pct) && pct >= PERFECT_PCT;

// The colour for a percentage: { name, rgb: [r, g, b] }, or null when there is no score.
export function tipColor(pct) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const p = Math.max(0, Math.min(100, pct));
  let i = 0;
  while (i < TIP_STOPS.length - 2 && p < TIP_STOPS[i + 1][0]) i++;
  const [p1, n1, ...c1] = TIP_STOPS[i];
  const [p2, n2, ...c2] = TIP_STOPS[i + 1];
  const t = p1 === p2 ? 0 : (p1 - p) / (p1 - p2);
  return { name: t < 0.5 ? n1 : n2, rgb: c1.map((v, k) => Math.round(v + (c2[k] - v) * t)) };
}

// The inline style that gives a bubble its glow colour ('' when there is no score).
export const tipStyle = (pct) => {
  const c = tipColor(pct);
  return c ? `--g:${c.rgb.join(' ')}` : '';
};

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
