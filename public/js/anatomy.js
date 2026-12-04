// Sentence anatomy: marks the structure of any French sentence so you learn to
// see it as a reusable frame plus a slot you fill in.
//   frame  (highlight)        fixed words you reuse as-is: "Ça te dit de"
//   slot   (green dotted)     what you swap in: "prendre un verre"
//   slang  (yellow dotted)    casual word, with its neutral equivalent
//   verb   (pink dotted)      a verb form that changes the meaning
//   spoken (grey dotted)      a spoken shortcut: t'as, y a, a dropped "ne"
// and a third layer, endings, that colours only the letters that carry grammar:
//   end-verb   (pink letters)  the ending that says who and when: ferais, tu rentres, nous allons
//   end-agree  (teal letters)  feminine / plural agreement: nouvelle, je suis allée, seules
// Pure functions: analyse() returns marks, annotate() returns HTML.

import { PATTERNS, FN_BY_ID } from './data/functions.js';
import { FRAMES, SLOTS, frameLead } from './data/frames.js';
import { SLANG, SPOKEN } from './data/slang.js';

const L = '\\p{L}';
const norm = (s) => s.toLowerCase().replace(/[’`]/g, "'"); // same length as the input

// --- Frames: curated frames, then every multi-word move from the library -----------

const slotFromEnding = (lead) => {
  const t = norm(lead).trim();
  if (/\b(il faut (absolument )?que|je doute que|pas sûre? que|il se peut que|pour que|bien que|avant que|ça m'étonnerait que)$/.test(t)) return 'subj';
  if (/\b(de|d'|à)$/.test(t)) return 'inf';
  if (/\b(que|qu')$/.test(t)) return 'clause';
  return null;
};

function buildFrameIndex() {
  const out = [];
  const seen = new Set();
  const add = (key, entry) => {
    const k = norm(key).replace(/\s+/g, ' ').trim();
    if (k.length < 5 || !k.includes(' ') || seen.has(k)) return;
    seen.add(k);
    out.push({ ...entry, key: k });
    // Elision: "de aller" never happens, so match "d'" and "qu'" too.
    for (const [a, b] of [[' de', " d'"], [' que', " qu'"]]) if (k.endsWith(a)) add(k.slice(0, -a.length) + b, entry);
  };
  for (const f of FRAMES) add(frameLead(f), { type: 'frame', id: f.id, slot: f.slot });
  for (const p of PATTERNS) {
    for (const alt of p.fr.split(/\s+\/\s+/)) {
      // "Tu ferais mieux de…" takes a slot; sentence starters ("En fait, …") don't.
      const hasSlot = /…/.test(alt) && !/,\s*…/.test(alt);
      const lead = alt.replace(/\s*\([^)]*\)/g, '').split('…')[0].replace(/[\s,.!?:;]+$/, '').trim();
      if (!lead) continue;
      add(lead, { type: 'pattern', id: p.id, slot: hasSlot ? slotFromEnding(lead) || 'clause' : null });
    }
  }
  return out.sort((a, b) => b.key.length - a.key.length);
}
let FRAME_INDEX = null;
const frameIndex = () => (FRAME_INDEX ||= buildFrameIndex());

// --- Verb signals -------------------------------------------------------------------------

const AUX = "j'ai|t'as|tu as|il a|elle a|on a|nous avons|vous avez|ils ont|elles ont|je suis|t'es|tu es|il est|elle est|on est|nous sommes|vous êtes|ils sont|elles sont|je me suis|tu t'es|il s'est|elle s'est|on s'est|ils se sont";
const ADV = 'pas|jamais|déjà|bien|beaucoup|trop|vraiment|toujours|encore|tout|enfin|presque|failli';
const PARTICIPLE = `[${L}]{2,}(?:é|ée|és|ées|i|ie|is|ies|it|u|ue|us|ues|ert|erte|ort|orte|int|ainte|eint|einte)`;
const NOT_PARTICIPLE = new Set(['désolé', 'désolée', 'fatigué', 'fatiguée', 'occupé', 'occupée', 'pressé', 'pressée', 'ravi', 'ravie', 'joli', 'jolie', 'gentil', 'inquiet', 'prêt', 'sûr', 'là', 'aussi', 'ici', 'ami', 'amie', 'samedi', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'dimanche', 'midi', 'minuit', 'tout', 'du', 'su']);
const PC_RE = new RegExp(`(?<![${L}'])(${AUX})(?:\\s+(?:ne\\s+|n'))?(?:\\s+(?:${ADV}))?\\s+(${PARTICIPLE})(?![${L}])`, 'giu');
const FUTUR_PROCHE = new RegExp(`(?<![${L}'])(je vais|tu vas|il va|elle va|on va|nous allons|vous allez|ils vont|elles vont)\\s+(?:(?:me|te|se|le|la|les|lui|leur|y|en|nous|vous)\\s+|[mtsl]'|y\\s+|en\\s+)?([${L}]+(?:er|ir|re|oir))(?![${L}])`, 'giu');
const VENIR_DE = new RegExp(`(?<![${L}'])(je viens|tu viens|il vient|elle vient|on vient|nous venons|vous venez|ils viennent)\\s+(?:de|d')`, 'giu');

const COND_STEMS = ['ser', 'aur', 'fer', 'ir', 'voudr', 'pourr', 'devr', 'saur', 'viendr', 'tiendr', 'faudr', 'vaudr', 'verr', 'enverr', 'courr', 'mourr', 'mettr', 'pleuvr', 'recevr', 'prendr', 'attendr', 'rendr', 'perdr', 'vendr', 'répondr', 'descendr', 'entendr', 'apprendr', 'comprendr', 'boir', 'dir', 'lir', 'écrir', 'finir', 'partir', 'sortir', 'dormir', 'choisir', 'réussir', 'ouvrir', 'offrir', 'servir', 'sentir', 'vivr', 'suivr', 'connaîtr', 'paraîtr', 'croir'];
const ENDINGS = ['ais', 'ait', 'ions', 'iez', 'aient'];
const COND_WORDS = new Set(COND_STEMS.flatMap((s) => ENDINGS.map((e) => s + e)));
const IMP_EXCLUDE = new Set('mais jamais désormais biais français anglais japonais portugais sénégalais congolais irlandais écossais hollandais polonais marseillais lyonnais bordelais libanais néerlandais palais relais marais délais essais rabais balais frais vrais mauvais épais niais lait trait portrait attrait extrait retrait souhait bienfait forfait parfait satisfait fait refait défait méfait abstrait distrait connais connait reconnais parais parait apparais disparais nais nait vais fais sais tais plait'.split(' '));

export function verbSignal(word) {
  const w = norm(word).replace(/^(?:j|t|l|m|s|n|qu|c|d)'/, '');
  if (COND_WORDS.has(w) || (/er(ais|ait|aient)$/.test(w) && w.length >= 7 && !IMP_EXCLUDE.has(w))) return 'cond';
  if (/(ais|ait|aient)$/.test(w) && w.length >= 5 && !IMP_EXCLUDE.has(w)) return 'imp';
  return null;
}

export const VERB_INFO = {
  pc: { label: 'Passé composé', en: 'A finished event: did / have done.' },
  imp: { label: 'Imparfait', en: 'Background or ongoing past: was doing, used to, meant to. Also softens a request (je voulais…).' },
  cond: { label: 'Conditionnel', en: 'Would / could / should: polite requests, hypotheticals, advice.' },
  fp: { label: 'Futur proche', en: 'Aller + infinitive: going to do.' },
  pr: { label: 'Venir de', en: 'Venir de + infinitive: have just done.' },
};


// --- Endings: only the letters that carry the grammar ------------------------------------------

const SUBJ_ENDING = { tu: /(?:es|s|x)$/, nous: /ons$/, vous: /ez$/, ils: /ent$/, elles: /ent$/, je: /(?:s|x)$/, "j'": /(?:s|x)$/ };
const SUBJ_RE = new RegExp(`(?<![${L}'])(tu|nous|vous|ils|elles|je|j')(?:\\s+|(?<=')(?=[${L}]))(?:(?:ne|n'|me|m'|te|t'|se|s'|le|la|les|l'|lui|leur|y|en|nous|vous)\\s*)*([${L}]{3,})(?![${L}'])`, 'giu');
const NOT_VERB_AFTER_SUBJ = new Set(['pas', 'plus', 'jamais', 'aussi', 'tous', 'toutes', 'deux', 'trois', 'mais', 'avec', 'chez', 'dans', 'sans', 'sous', 'vers', 'après', 'depuis', 'moins', 'très', 'trop', 'alors', 'donc', 'toujours', 'encore', 'souvent', 'déjà', 'ensemble']);
const ETRE = "je suis|j'suis|t'es|tu es|il est|elle est|on est|c'est|nous sommes|vous êtes|ils sont|elles sont|je me sens|tu te sens|il se sent|elle se sent|je reste|tu restes|elle reste";
const ETRE_ADJ = new RegExp(`(?<![${L}'])(?:${ETRE})(?:\\s+(?:${ADV}|si|très|assez|un peu|plus|moins))?\\s+([${L}]{3,})(?![${L}])`, 'giu');
// Feminine / plural endings after "être": [pattern on the word, which group is coloured].
const AGREE_TAIL = /(?:é|i|u|nt|rt|ût|ûr|ur|ul|is|it|ain|in|and|ard|ond|ot|et|êt|ert|ort|ais|ois|eux|if|er)(es|e|s)$/u;
// Adjectives that come before the noun, in their feminine or plural forms: word → letters to colour.
const PRENOMINAL = {
  nouvelle: 'elle', nouvelles: 'elles', belle: 'elle', belles: 'elles', vieille: 'ille', vieilles: 'illes',
  bonne: 'ne', bonnes: 'nes', petite: 'e', petites: 'es', grande: 'e', grandes: 'es', grosse: 'se', grosses: 'ses',
  longue: 'ue', longues: 'ues', première: 'ère', premières: 'ères', dernière: 'ère', dernières: 'ères',
  mauvaise: 'se', mauvaises: 'ses', jolie: 'e', jolies: 'es', seule: 'e', seules: 'es', chère: 'ère', chères: 'ères',
  prochaine: 'e', prochaines: 'es', vraie: 'e', vraies: 'es', meilleure: 'e', meilleures: 'es', toutes: 'tes', heureuse: 'se', heureuses: 'ses',
  contente: 'e', contentes: 'es', fatiguée: 'e', fatiguées: 'es', désolée: 'e', désolées: 'es', prête: 'e', prêtes: 'es', sûre: 'e', sûres: 'es', ravie: 'e', ravies: 'es',
};
// The agreement letters of a past participle (allée → "e", parties → "es"), or ''.
function participleAgree(w) {
  const m = /(?:é|i|u|is|it|ert|ort|int)(es|e|s)$/u.exec(norm(w));
  if (!m) return '';
  const stem = w.slice(0, w.length - m[1].length);
  // "pris", "mis", "compris": the s belongs to the participle itself.
  if (m[1] === 's' && /i$/.test(norm(stem))) return '';
  return m[1];
}

// --- Analysis --------------------------------------------------------------------------------

const wordRe = (src) => new RegExp(`(?<![${L}'])(?:${src.replace(/'/g, "['’]")})(?![${L}])`, 'giu');
const SLANG_RES = SLANG.map((s) => ({ ...s, rx: wordRe(s.re) }));
const SPOKEN_RES = SPOKEN.map((s) => ({ ...s, rx: wordRe(s.re) }));

// Returns two layers of marks over the text: structure (frame/slot) and signal
// (slang/verb/spoken). Each mark: { start, end, kind, ... }.
export function analyse(text) {
  const raw = String(text ?? '');
  const t = norm(raw);
  const structure = [];
  const taken = new Uint8Array(raw.length);
  const free = (a, b) => {
    for (let i = a; i < b; i++) if (taken[i]) return false;
    return true;
  };
  const isL = (ch) => !!ch && /\p{L}/u.test(ch);

  for (const f of frameIndex()) {
    let from = 0;
    for (;;) {
      const at = t.indexOf(f.key, from);
      if (at < 0) break;
      from = at + 1;
      const end = at + f.key.length;
      if (isL(t[at - 1]) || (!f.key.endsWith("'") && isL(t[end]))) continue;
      if (!free(at, end)) continue;
      structure.push({ start: at, end, kind: 'frame', type: f.type, id: f.id, slot: f.slot });
      for (let i = at; i < end; i++) taken[i] = 1;
      if (!f.slot) continue;
      // The slot runs to the end of the clause (or is the "…" placeholder).
      let s = end;
      while (s < raw.length && /[\s, ]/.test(raw[s])) s++;
      if (raw[s] === '…') {
        structure.push({ start: s, end: s + 1, kind: 'slot', slot: f.slot, frame: f.id, blank: true });
        taken[s] = 1;
        continue;
      }
      let e = s;
      let words = 0;
      while (e < raw.length && !/[.!?;:…\n—,]/.test(raw[e]) && words < 9) {
        if (raw[e] === ' ' && raw[e - 1] !== ' ') words++;
        e++;
      }
      while (e > s && /[\s ,]/.test(raw[e - 1])) e--;
      if (e > s && free(s, e)) {
        structure.push({ start: s, end: e, kind: 'slot', slot: f.slot, frame: f.id });
        for (let i = s; i < e; i++) taken[i] = 1;
      }
    }
  }

  const signal = [];
  const used = new Uint8Array(raw.length);
  const put = (start, end, mark) => {
    for (let i = start; i < end; i++) if (used[i]) return;
    signal.push({ start, end, ...mark });
    for (let i = start; i < end; i++) used[i] = 1;
  };
  const scan = (rx, fn) => {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(raw))) {
      fn(m);
      if (m[0].length === 0) rx.lastIndex++;
    }
  };
  for (const s of SLANG_RES) scan(s.rx, (m) => put(m.index, m.index + m[0].length, { kind: 'slang', neutral: s.neutral, en: s.en, note: s.note, word: m[0] }));
  for (const s of SPOKEN_RES) scan(s.rx, (m) => put(m.index, m.index + m[0].length, { kind: 'spoken', full: s.full, en: s.en, word: m[0] }));
  scan(PC_RE, (m) => {
    if (NOT_PARTICIPLE.has(norm(m[2]))) return;
    put(m.index, m.index + m[0].length, { kind: 'verb', verb: 'pc', word: m[0] });
  });
  scan(FUTUR_PROCHE, (m) => put(m.index, m.index + m[0].length, { kind: 'verb', verb: 'fp', word: m[0] }));
  scan(VENIR_DE, (m) => put(m.index, m.index + m[0].length, { kind: 'verb', verb: 'pr', word: m[0] }));
  const words = [...raw.matchAll(new RegExp(`[${L}'’]+`, 'gu'))];
  words.forEach((m, i) => {
    const w = m[0];
    const v = verbSignal(w);
    if (v) {
      const lead = /^(?:j|t|l|m|s|n|qu|c|d)['’]/i.exec(w)?.[0].length || 0;
      put(m.index + lead, m.index + w.length, { kind: 'verb', verb: v, word: w.slice(lead) });
    }
    // A dropped "ne": "pas" inside a clause with no "ne" before it.
    if (norm(w) === 'pas' && i > 0) {
      const clauseStart = Math.max(raw.lastIndexOf('.', m.index), raw.lastIndexOf(',', m.index), raw.lastIndexOf('?', m.index), raw.lastIndexOf('!', m.index), raw.lastIndexOf('—', m.index));
      const clause = norm(raw.slice(clauseStart + 1, m.index));
      const prev = norm(words[i - 1][0]);
      const words_ = clause.trim().split(/\s+/).filter(Boolean);
      if (words_.length && !/(^|[\s'])(ne|n')/.test(clause + ' ') && !/n'/.test(clause) && !['pourquoi', 'ou', 'non', 'mais', 'et', 'pas', 'si'].includes(prev)) {
        put(m.index, m.index + w.length, { kind: 'spoken', full: 'ne … pas', en: 'The "ne" was dropped, as it nearly always is in speech.', word: w });
      }
    }
  });

  // Endings: a layer of its own, inside the marks above.
  const endings = [];
  const endUsed = new Uint8Array(raw.length);
  const end = (start, stop, kind, info = {}) => {
    if (stop <= start) return;
    for (let i = start; i < stop; i++) if (endUsed[i]) return;
    endings.push({ start, end: stop, kind, ...info });
    for (let i = start; i < stop; i++) endUsed[i] = 1;
  };
  // A word's last `n` letters, given where the word ends.
  const tail = (stop, n, kind, info) => end(stop - n, stop, kind, info);
  for (const g of signal) {
    if (g.kind !== 'verb') continue;
    const w = raw.slice(g.start, g.end);
    if (g.verb === 'cond' || g.verb === 'imp') {
      const m = /(ais|ait|ions|iez|aient)$/i.exec(w);
      if (m) tail(g.end, m[1].length, 'end-verb', { verb: g.verb, ending: m[1] });
    } else if (g.verb === 'pc') {
      const part = /[\p{L}]+$/u.exec(w)?.[0] || '';
      const agree = participleAgree(part);
      if (agree) tail(g.end, agree.length, 'end-agree', { ending: agree, word: part });
      const base = part.slice(0, part.length - agree.length);
      const v = /(é|i|u)$/u.exec(norm(base));
      if (v) end(g.end - agree.length - 1, g.end - agree.length, 'end-verb', { verb: 'pc', ending: base.slice(-1) });
    } else if (g.verb === 'fp') {
      const m = /(er|ir|re|oir)$/i.exec(w);
      if (m) tail(g.end, m[1].length, 'end-verb', { verb: 'fp', ending: m[1] });
    }
  }
  scan(SUBJ_RE, (m) => {
    const subj = norm(m[1]);
    const w = m[2];
    if (NOT_VERB_AFTER_SUBJ.has(norm(w))) return;
    const e = SUBJ_ENDING[subj]?.exec(norm(w));
    if (!e || e[0].length >= w.length) return;
    const stop = m.index + m[0].length;
    tail(stop, e[0].length, 'end-verb', { verb: 'present', ending: w.slice(-e[0].length), subj: m[1] });
  });
  scan(ETRE_ADJ, (m) => {
    const w = m[1];
    const a = AGREE_TAIL.exec(norm(w));
    if (!a) return;
    tail(m.index + m[0].length, a[1].length, 'end-agree', { ending: w.slice(-a[1].length), word: w });
  });
  for (const m of words) {
    const w = m[0].replace(/^(?:[a-z]|qu)['’]/i, '');
    const t2 = PRENOMINAL[norm(w)];
    if (t2) tail(m.index + m[0].length, t2.length, 'end-agree', { ending: t2, word: w });
  }

  return { structure: structure.sort((a, b) => a.start - b.start), signal: signal.sort((a, b) => a.start - b.start), endings: endings.sort((a, b) => a.start - b.start) };
}

// --- HTML ------------------------------------------------------------------------------------

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ESC[c]);
export const typography = (s) => String(s ?? '').replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');

// Encodes a mark for the tap-to-explain popover.
const enc = (m) => esc(JSON.stringify(m));

export function annotate(text) {
  const raw = typography(text);
  if (!raw) return '';
  const { structure, signal, endings } = analyse(raw);
  if (!structure.length && !signal.length && !endings.length) return esc(raw);
  // Cut the text wherever any mark starts or ends.
  const cuts = new Set([0, raw.length]);
  for (const m of [...structure, ...signal, ...endings]) cuts.add(m.start).add(m.end);
  const points = [...cuts].sort((a, b) => a - b);
  const at = (list, i) => list.find((m) => m.start <= i && i < m.end);
  let html = '';
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k];
    const b = points[k + 1];
    const piece = esc(raw.slice(a, b));
    const s = at(structure, a);
    const g = at(signal, a);
    const e = at(endings, a);
    if (!s && !g && !e) {
      html += piece;
      continue;
    }
    const cls = ['an'];
    const data = [];
    if (s) {
      cls.push(s.kind === 'frame' ? 'an-frame' : 'an-slot');
      if (s.blank) cls.push('an-blank');
      data.push(s);
    }
    if (g) {
      cls.push(`an-${g.kind}`);
      data.push(g);
    }
    if (e) {
      cls.push(`an-${e.kind}`);
      if (!g) data.push(e);
    }
    html += `<span class="${cls.join(' ')}" data-an="${enc(data)}">${piece}</span>`;
  }
  // One inline wrapper, so flex containers keep the spaces between marked pieces.
  return `<span class="anw">${html}</span>`;
}

// --- Explanations for the popover --------------------------------------------------------------

export function explain(marks) {
  return marks.map((m) => {
    if (m.kind === 'frame') {
      const curated = m.type === 'frame' ? FRAMES.find((f) => f.id === m.id) : null;
      const p = m.type === 'pattern' ? PATTERNS.find((x) => x.id === m.id) : null;
      const fn = p ? FN_BY_ID.get(p.fn) : null;
      return {
        kind: 'frame',
        title: curated ? curated.frame.replace('[]', '…') : p?.fr || '',
        en: curated?.en || p?.en || '',
        note: curated?.note || p?.note || '',
        slot: m.slot ? SLOTS[m.slot] : null,
        swaps: curated ? curated.swaps : p?.ex ? [{ en: p.ex.en, fill: p.ex.fr, full: true }] : [],
        frameId: curated?.id || null,
        move: fn ? { id: fn.id, name: fn.name } : null,
      };
    }
    if (m.kind === 'slot') return { kind: 'slot', title: SLOTS[m.slot]?.label || 'Your words', note: SLOTS[m.slot]?.hint || '', blank: !!m.blank };
    if (m.kind === 'slang') return { kind: 'slang', title: m.word, en: m.en, note: `Neutral: ${m.neutral}${m.note ? '. ' + m.note : ''}` };
    if (m.kind === 'spoken') return { kind: 'spoken', title: m.word, en: m.en, note: `Full form: ${m.full}` };
    if (m.kind === 'verb') return { kind: 'verb', title: `${VERB_INFO[m.verb].label}: ${m.word}`, en: VERB_INFO[m.verb].en };
    if (m.kind === 'end-verb') return { kind: 'verb', title: `Ending: -${m.ending}`, en: m.subj ? `The ending that goes with “${m.subj}”.` : 'The ending tells you who and when.' };
    if (m.kind === 'end-agree') return { kind: 'agree', title: `Agreement: -${m.ending}`, en: `“${m.word}” takes -${m.ending} to match a feminine or plural word.` };
    return null;
  }).filter(Boolean);
}
