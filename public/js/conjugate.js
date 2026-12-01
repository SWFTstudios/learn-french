// Conjugation engine: pure functions, no DOM (tested in tests/conjugate.test.js).
//
//   conjugate('aller', 'futur', 'nous')          → "nous irons"
//   conjugate('aller', 'passe-compose', 'je')    → "je suis allé(e)"
//   conjugate('faire', 'subjonctif', 'il')       → "qu'il fasse"
//
// Persons are 0–5 or a pronoun ("je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles").
// Agreement convention for être verbs: je/tu "allé(e)", il "allé", elle "allée",
// nous "allé(e)s", vous "allé(e)(s)", ils "allés", elles "allées".
//
// Supported: the irregular verbs below and their families, partir-type verbs, regular
// -ir (finir) and -re (vendre) verbs from the lists, regular -er verbs (with the
// manger / commencer spelling changes) and appeler, acheter, préférer.

import { normalize } from './answer.js';

export const PERSONS = ['je', 'tu', 'il', 'nous', 'vous', 'ils'];
const PERSON_INDEX = { je: 0, tu: 1, il: 2, elle: 2, on: 2, nous: 3, vous: 4, ils: 5, elles: 5 };

export const TENSES = {
  present: { label: 'présent', short: 'présent' },
  'passe-compose': { label: 'passé composé', short: 'passé composé' },
  imparfait: { label: 'imparfait', short: 'imparfait' },
  'plus-que-parfait': { label: 'plus-que-parfait', short: 'plus-que-parfait' },
  'futur-proche': { label: 'futur proche', short: 'futur proche' },
  futur: { label: 'futur simple', short: 'futur' },
  conditionnel: { label: 'conditionnel présent', short: 'conditionnel' },
  'conditionnel-passe': { label: 'conditionnel passé', short: 'conditionnel passé' },
  subjonctif: { label: 'subjonctif présent', short: 'subjonctif' },
};

// The six tenses the drill covers.
export const DRILL_TENSES = ['present', 'passe-compose', 'imparfait', 'futur', 'conditionnel', 'subjonctif'];

// Drill verbs, most useful first.
export const DRILL_VERBS = [
  'être', 'avoir', 'aller', 'faire', 'parler', 'finir', 'vendre', 'pouvoir', 'vouloir', 'devoir', 'savoir', 'venir', 'prendre',
  'dire', 'voir', 'mettre', 'partir', 'manger', 'commencer', 'connaître', 'croire', 'boire', 'tenir', 'appeler', 'acheter', 'préférer',
];

// "être" → "etre", "connaître" → "connaitre": for ids and URLs.
export const slug = (inf) => inf.normalize('NFD').replace(/[̀-ͯ]/g, '');

const split = (s) => s.split(' ');

// --- Verb data ------------------------------------------------------------------------------

// present: the six forms. fut: futur/conditionnel stem. pp: past participle.
// subj: only where the two-stem rule (ils → je/tu/il/ils, nous → nous/vous) doesn't work.
const IRREGULAR = {
  être: { present: 'suis es est sommes êtes sont', imp: 'ét', fut: 'ser', pp: 'été', subj: 'sois sois soit soyons soyez soient' },
  avoir: { present: 'ai as a avons avez ont', fut: 'aur', pp: 'eu', subj: 'aie aies ait ayons ayez aient' },
  aller: { present: 'vais vas va allons allez vont', fut: 'ir', pp: 'allé', aux: 'être', subj: 'aille ailles aille allions alliez aillent' },
  faire: { present: 'fais fais fait faisons faites font', fut: 'fer', pp: 'fait', subj: 'fasse fasses fasse fassions fassiez fassent' },
  pouvoir: { present: 'peux peux peut pouvons pouvez peuvent', fut: 'pourr', pp: 'pu', subj: 'puisse puisses puisse puissions puissiez puissent' },
  vouloir: { present: 'veux veux veut voulons voulez veulent', fut: 'voudr', pp: 'voulu', subj: 'veuille veuilles veuille voulions vouliez veuillent' },
  devoir: { present: 'dois dois doit devons devez doivent', fut: 'devr', pp: 'dû' },
  savoir: { present: 'sais sais sait savons savez savent', fut: 'saur', pp: 'su', subj: 'sache saches sache sachions sachiez sachent' },
  venir: { present: 'viens viens vient venons venez viennent', fut: 'viendr', pp: 'venu', aux: 'être' },
  tenir: { present: 'tiens tiens tient tenons tenez tiennent', fut: 'tiendr', pp: 'tenu' },
  prendre: { present: 'prends prends prend prenons prenez prennent', fut: 'prendr', pp: 'pris' },
  mettre: { present: 'mets mets met mettons mettez mettent', fut: 'mettr', pp: 'mis' },
  dire: { present: 'dis dis dit disons dites disent', fut: 'dir', pp: 'dit' },
  voir: { present: 'vois vois voit voyons voyez voient', fut: 'verr', pp: 'vu' },
  connaître: { present: 'connais connais connaît connaissons connaissez connaissent', fut: 'connaîtr', pp: 'connu' },
  croire: { present: 'crois crois croit croyons croyez croient', fut: 'croir', pp: 'cru' },
  boire: { present: 'bois bois boit buvons buvez boivent', fut: 'boir', pp: 'bu' },
};

// Verbs built on another: [model, prefix, auxiliary].
export const FAMILY = {
  apprendre: ['prendre', 'ap'],
  comprendre: ['prendre', 'com'],
  surprendre: ['prendre', 'sur'],
  devenir: ['venir', 'de', 'être'],
  revenir: ['venir', 're', 'être'],
  obtenir: ['tenir', 'ob'],
  retenir: ['tenir', 're'],
  permettre: ['mettre', 'per'],
  promettre: ['mettre', 'pro'],
  admettre: ['mettre', 'ad'],
  reconnaître: ['connaître', 're'],
  revoir: ['voir', 're'],
  refaire: ['faire', 're'],
};

// partir type: pars, part, partons. [auxiliary]
const PARTIR_TYPE = { partir: 'être', sortir: 'être', dormir: 'avoir', sentir: 'avoir', servir: 'avoir', mentir: 'avoir' };

const REGULAR_IR = new Set(['finir', 'choisir', 'réussir', 'grandir', 'réfléchir', 'remplir', 'obéir', 'agir', 'grossir', 'maigrir']);
const REGULAR_RE = new Set(['vendre', 'attendre', 'entendre', 'répondre', 'perdre', 'descendre', 'rendre']);

// -er verbs whose stem changes when the ending is silent: [boot stem, futur stem].
const STEM_CHANGE = {
  appeler: ['appell', 'appeller'],
  rappeler: ['rappell', 'rappeller'],
  acheter: ['achèt', 'achèter'],
  préférer: ['préfèr', 'préférer'],
  espérer: ['espèr', 'espérer'],
  lever: ['lèv', 'lèver'],
};

// The "house of être" (DR MRS VANDERTRAMP) verbs this engine knows.
export const ETRE_VERBS = new Set([
  'aller', 'venir', 'arriver', 'partir', 'entrer', 'sortir', 'monter', 'descendre', 'naître', 'mourir', 'rester', 'tomber',
  'retourner', 'rentrer', 'devenir', 'revenir',
]);

const PRES_ER = ['e', 'es', 'e', 'ons', 'ez', 'ent'];
const FUT_END = ['ai', 'as', 'a', 'ons', 'ez', 'ont'];
const IMP_END = ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'];

// Soft g and c: mange + ions → mangions, commenç + ions → commencions.
function join(stem, ending) {
  if (/^[ie]/.test(ending)) {
    if (stem.endsWith('ge') && stem.length > 2) return stem.slice(0, -1) + ending;
    if (stem.endsWith('ç')) return stem.slice(0, -1) + 'c' + ending;
  }
  return stem + ending;
}

const cache = new Map();

// Everything the engine needs about one verb.
export function verbData(inf) {
  if (cache.has(inf)) return cache.get(inf);
  const d = build(inf);
  cache.set(inf, d);
  return d;
}

function build(inf) {
  let d;
  if (IRREGULAR[inf]) {
    const v = IRREGULAR[inf];
    d = { type: 'irregular', present: split(v.present), fut: v.fut, pp: v.pp, aux: v.aux || 'avoir', subj: v.subj ? split(v.subj) : null, imp: v.imp || null };
  } else if (FAMILY[inf]) {
    const [model, pre, aux] = FAMILY[inf];
    const m = verbData(model);
    d = { type: 'family', model, present: m.present.map((f) => pre + f), fut: pre + m.fut, pp: pre + m.pp, aux: aux || 'avoir', subj: m.subj ? m.subj.map((f) => pre + f) : null, imp: null };
  } else if (PARTIR_TYPE[inf]) {
    const full = inf.slice(0, -2);
    const short = full.slice(0, -1);
    d = { type: 'partir', present: [short + 's', short + 's', short + 't', full + 'ons', full + 'ez', full + 'ent'], fut: inf, pp: full + 'i', aux: PARTIR_TYPE[inf], subj: null, imp: null };
  } else if (REGULAR_IR.has(inf)) {
    const s = inf.slice(0, -2);
    d = { type: 'ir', present: [s + 'is', s + 'is', s + 'it', s + 'issons', s + 'issez', s + 'issent'], fut: inf, pp: s + 'i', aux: 'avoir', subj: null, imp: null };
  } else if (REGULAR_RE.has(inf)) {
    const s = inf.slice(0, -2);
    d = { type: 're', present: [s + 's', s + 's', s, s + 'ons', s + 'ez', s + 'ent'], fut: inf.slice(0, -1), pp: s + 'u', aux: ETRE_VERBS.has(inf) ? 'être' : 'avoir', subj: null, imp: null };
  } else if (/er$/.test(inf) && inf !== 'aller') {
    if (/yer$/.test(inf) || (!STEM_CHANGE[inf] && /[eé][^aeiouyéèêh]er$/.test(inf))) throw new Error(`Unsupported stem-changing verb: ${inf}`);
    const s = inf.slice(0, -2);
    const [boot, fut] = STEM_CHANGE[inf] || [s, inf];
    const nous = s.endsWith('g') ? s + 'eons' : s.endsWith('c') ? s.slice(0, -1) + 'çons' : s + 'ons';
    d = { type: STEM_CHANGE[inf] ? 'er-stem' : 'er', present: [boot + 'e', boot + 'es', boot + 'e', nous, s + 'ez', boot + 'ent'], fut, pp: s + 'é', aux: ETRE_VERBS.has(inf) ? 'être' : 'avoir', subj: null, imp: null };
  } else {
    throw new Error(`Unknown verb: ${inf}`);
  }
  // Imparfait stem: nous form minus -ons (être is the only exception).
  d.impStem = d.imp || d.present[3].replace(/ons$/, '');
  // Subjonctif: from "ils" (je, tu, il, ils) and "nous" (nous, vous) unless listed.
  const ilsStem = d.present[5].replace(/ent$/, '');
  d.subjForms = d.subj || [ilsStem + 'e', ilsStem + 'es', ilsStem + 'e', join(d.impStem, 'ions'), join(d.impStem, 'iez'), ilsStem + 'ent'];
  d.ilsStem = ilsStem;
  d.irregularSubj = !!d.subj;
  d.irregularFut = d.fut !== inf && d.fut !== inf.slice(0, -1);
  return d;
}

export function isSupported(inf) {
  try {
    verbData(inf);
    return true;
  } catch {
    return false;
  }
}

// --- Forms -----------------------------------------------------------------------------------

const VOWEL = /^[aeiouyhàâäéèêëîïôöûü]/i;

function personOf(person) {
  if (typeof person === 'number') return { i: person, pro: PERSONS[person] };
  const p = String(person).toLowerCase();
  if (!(p in PERSON_INDEX)) throw new Error(`Unknown person: ${person}`);
  return { i: PERSON_INDEX[p], pro: p };
}

const withPronoun = (pro, form) => (pro === 'je' && VOWEL.test(form) ? `j'${form}` : `${pro} ${form}`);

const AGREE = { je: '(e)', tu: '(e)', il: '', on: '', elle: 'e', nous: '(e)s', vous: '(e)(s)', ils: 's', elles: 'es' };

// The bare verb form (no pronoun) for one person.
function bare(inf, tense, i) {
  const d = verbData(inf);
  switch (tense) {
    case 'present':
      return d.present[i];
    case 'imparfait':
      return join(d.impStem, IMP_END[i]);
    case 'futur':
      return d.fut + FUT_END[i];
    case 'conditionnel':
      return d.fut + IMP_END[i];
    case 'subjonctif':
      return d.subjForms[i];
    default:
      throw new Error(`Unknown simple tense: ${tense}`);
  }
}

const COMPOUND = { 'passe-compose': 'present', 'plus-que-parfait': 'imparfait', 'conditionnel-passe': 'conditionnel' };

export function conjugate(inf, tense, person) {
  const { i, pro } = personOf(person);
  if (tense === 'futur-proche') return withPronoun(pro, `${bare('aller', 'present', i)} ${inf}`);
  if (COMPOUND[tense]) {
    const d = verbData(inf);
    const pp = d.aux === 'être' ? d.pp + AGREE[pro] : d.pp;
    return withPronoun(pro, `${bare(d.aux, COMPOUND[tense], i)} ${pp}`);
  }
  if (!TENSES[tense]) throw new Error(`Unknown tense: ${tense}`);
  const form = withPronoun(pro, bare(inf, tense, i));
  if (tense === 'subjonctif') return /^(il|elle|on|ils|elles)\b/.test(form) ? `qu'${form}` : `que ${form}`;
  return form;
}

// All six forms of one tense.
export const table = (inf, tense) => PERSONS.map((_, i) => conjugate(inf, tense, i));

// Impératif: [tu, nous, vous], or null (pouvoir has none).
const IMPERATIVE = { être: 'sois soyons soyez', avoir: 'aie ayons ayez', savoir: 'sache sachons sachez', vouloir: 'veuille veuillons veuillez' };
export function imperative(inf) {
  if (inf === 'pouvoir') return null;
  if (IMPERATIVE[inf]) return split(IMPERATIVE[inf]);
  const d = verbData(inf);
  const tu = d.present[1].endsWith('es') || inf === 'aller' ? d.present[1].slice(0, -1) : d.present[1];
  return [tu, d.present[3], d.present[4]];
}

const subjStems = (d) => {
  const nous = d.subjForms[3].replace(/ions$/, '');
  return nous === d.ilsStem ? `${d.ilsStem}-` : `${d.ilsStem}- / ${nous}-`;
};

// The key stems, for verb pages.
export function stems(inf) {
  const d = verbData(inf);
  return {
    present: d.present,
    fut: d.fut,
    imp: d.impStem,
    pp: d.pp,
    aux: d.aux,
    subj: d.irregularSubj ? `${conjugate(inf, 'subjonctif', 0)}, ${conjugate(inf, 'subjonctif', 3)}` : subjStems(d),
    model: d.model || null,
  };
}

// --- Explanations ------------------------------------------------------------------------------

const ENDINGS = {
  present: { er: '-e, -es, -e, -ons, -ez, -ent', ir: '-is, -is, -it, -issons, -issez, -issent', re: '-s, -s, (nothing), -ons, -ez, -ent' },
  imparfait: '-ais, -ais, -ait, -ions, -iez, -aient',
  futur: '-ai, -as, -a, -ons, -ez, -ont',
};

// One short line on how a form is built.
export function hint(inf, tense) {
  const d = verbData(inf);
  switch (tense) {
    case 'present':
      if (d.type === 'er') {
        if (inf.endsWith('ger')) return 'Regular -er, but "nous mangeons": the e keeps the g soft.';
        if (inf.endsWith('cer')) return 'Regular -er, but "nous commençons": ç keeps the c soft.';
        return `Regular -er: ${inf.slice(0, -2)}- + ${ENDINGS.present.er}.`;
      }
      if (d.type === 'er-stem') return `The stem changes when the ending is silent: ${d.present[0]}, ${d.present[5]}, but nous ${d.present[3]}.`;
      if (d.type === 'ir') return `Regular -ir like finir: ${ENDINGS.present.ir}.`;
      if (d.type === 're') return `Regular -re like vendre: ${ENDINGS.present.re}.`;
      if (d.type === 'partir') return `Like partir: the consonant drops in the singular (${d.present[0]}), comes back in the plural (${d.present[3]}).`;
      if (d.type === 'family') return `Built on ${d.model}: same endings, with a prefix.`;
      return `Irregular: ${conjugate(inf, 'present', 0)}, nous ${d.present[3]}, ils ${d.present[5]}.`;
    case 'passe-compose':
      return d.aux === 'être' ? `être + ${d.pp}: the participle agrees with the subject.` : `avoir + ${d.pp}.`;
    case 'imparfait':
      if (inf === 'être') return `The only irregular stem: ét- + ${ENDINGS.imparfait}.`;
      if (d.impStem.endsWith('ge')) return `nous ${d.present[3]} → ${d.impStem}- before a (${join(d.impStem, 'ais')}), ${d.impStem.slice(0, -1)}- before i (nous ${join(d.impStem, 'ions')}).`;
      if (d.impStem.endsWith('ç')) return `nous ${d.present[3]} → ${d.impStem}- before a (${join(d.impStem, 'ais')}), ${d.impStem.slice(0, -1)}c- before i (nous ${join(d.impStem, 'ions')}).`;
      return `nous ${d.present[3]} → ${d.impStem}- + ${ENDINGS.imparfait}.`;
    case 'futur':
      if (d.type === 'er-stem') return d.fut === inf ? `Stem ${d.fut}- (the é stays) + ${ENDINGS.futur}.` : `The stem change stays: ${d.fut}- + ${ENDINGS.futur}.`;
      return d.irregularFut ? `Irregular stem ${d.fut}- + ${ENDINGS.futur}.` : `Stem ${d.fut}- + ${ENDINGS.futur}.`;
    case 'conditionnel':
      return `Futur stem ${d.fut}- + imparfait endings ${ENDINGS.imparfait}.`;
    case 'subjonctif':
      if (d.irregularSubj) return `Irregular subjonctif: ${conjugate(inf, 'subjonctif', 0)}, ${conjugate(inf, 'subjonctif', 3)}.`;
      return `ils ${d.present[5]} → ${d.ilsStem}- + -e, -es, -e, -ent; nous and vous as in the imparfait.`;
    default:
      return '';
  }
}

// --- English glosses ---------------------------------------------------------------------------

const EN_SUBJ = ['I', 'you', 'he/she', 'we', 'you', 'they'];

// base, 3rd person singular, simple past. Optional per-tense words.
const EN = {
  être: { base: 'be', past: 'was' },
  avoir: { base: 'have', s: 'has', past: 'had', still: 1 },
  aller: { base: 'go', s: 'goes', past: 'went' },
  faire: { base: 'do', s: 'does', past: 'did' },
  pouvoir: { base: 'can', s: 'can', past: 'could', pc: 'managed to', fut: 'be able to', cond: 'could', still: 1 },
  vouloir: { base: 'want', s: 'wants', past: 'wanted', pc: 'wanted (and tried) to', cond: 'would like', still: 1 },
  devoir: { base: 'have to', s: 'has to', past: 'had to', imp: 'was supposed to', impPl: 'were supposed to', cond: 'should', still: 1 },
  savoir: { base: 'know', s: 'knows', past: 'knew', pc: 'found out', still: 1 },
  venir: { base: 'come', s: 'comes', past: 'came' },
  prendre: { base: 'take', s: 'takes', past: 'took' },
  dire: { base: 'say', s: 'says', past: 'said' },
  voir: { base: 'see', s: 'sees', past: 'saw' },
  mettre: { base: 'put', s: 'puts', past: 'put' },
  partir: { base: 'leave', s: 'leaves', past: 'left' },
  connaître: { base: 'know', s: 'knows', past: 'knew', pc: 'met', still: 1 },
  croire: { base: 'believe', s: 'believes', past: 'believed', still: 1 },
  boire: { base: 'drink', s: 'drinks', past: 'drank' },
  tenir: { base: 'hold', s: 'holds', past: 'held' },
  parler: { base: 'speak', s: 'speaks', past: 'spoke' },
  finir: { base: 'finish', s: 'finishes', past: 'finished' },
  vendre: { base: 'sell', s: 'sells', past: 'sold' },
  manger: { base: 'eat', s: 'eats', past: 'ate' },
  commencer: { base: 'start', s: 'starts', past: 'started' },
  appeler: { base: 'call', s: 'calls', past: 'called' },
  acheter: { base: 'buy', s: 'buys', past: 'bought' },
  préférer: { base: 'prefer', s: 'prefers', past: 'preferred', still: 1 },
  apprendre: { base: 'learn', s: 'learns', past: 'learned' },
  comprendre: { base: 'understand', s: 'understands', past: 'understood', still: 1 },
  devenir: { base: 'become', s: 'becomes', past: 'became' },
  revenir: { base: 'come back', s: 'comes back', past: 'came back' },
  obtenir: { base: 'get', s: 'gets', past: 'got' },
  permettre: { base: 'allow', s: 'allows', past: 'allowed' },
  promettre: { base: 'promise', s: 'promises', past: 'promised' },
  sortir: { base: 'go out', s: 'goes out', past: 'went out' },
  dormir: { base: 'sleep', s: 'sleeps', past: 'slept' },
};

const BE_PRESENT = ['am', 'are', 'is', 'are', 'are', 'are'];
const BE_PAST = ['was', 'were', 'was', 'were', 'were', 'were'];

// "we will go", "he/she has been", "(that) they take". Null when there is no gloss.
export function gloss(inf, tense, person) {
  const e = EN[inf];
  if (!e) return null;
  const { i } = personOf(person);
  const S = EN_SUBJ[i];
  const be = inf === 'être';
  switch (tense) {
    case 'present':
      return `${S} ${be ? BE_PRESENT[i] : i === 2 ? e.s : e.base}`;
    case 'passe-compose':
      if (be) return `${S} ${i === 2 ? 'has' : 'have'} been`;
      return `${S} ${e.pc || e.past}`;
    case 'imparfait':
      if (be) return `${S} ${BE_PAST[i]}`;
      if (e.imp) return `${S} ${BE_PAST[i] === 'was' ? e.imp : e.impPl}`;
      return e.still ? `${S} ${e.past}` : `${S} used to ${e.base}`;
    case 'futur':
      return `${S} will ${e.fut || e.base}`;
    case 'conditionnel':
      return `${S} ${e.cond || `would ${e.base}`}`;
    case 'subjonctif':
      return `(that) ${S} ${e.base}`;
    default:
      return null;
  }
}

// --- Checking a typed form -------------------------------------------------------------------

// "allé(e)(s)" → allé, allée, allés, allées.
function expand(form) {
  let out = [form];
  for (;;) {
    const next = out.flatMap((f) => {
      const m = f.match(/\(([a-z]+)\)/);
      return m ? [f.replace(m[0], ''), f.replace(m[0], m[1])] : [f];
    });
    if (next.length === out.length) return [...new Set(out)];
    out = next;
  }
}

// Drops "que" and the subject pronoun: "que j'aille" → "aille".
const PRONOUN = /^(que |qu )?(je |j |tu |il |elle |on |nous |vous |ils |elles )?/;
const stripPronoun = (n) => n.replace(PRONOUN, '');

function accepted(inf, tense, i) {
  const pros = i === 2 ? ['il', 'elle', 'on'] : i === 5 ? ['ils', 'elles'] : [PERSONS[i]];
  const full = pros.flatMap((p) => expand(conjugate(inf, tense, p))).map(normalize);
  return new Set([...full, ...full.map((f) => f.replace(/^(que |qu )/, '')), ...full.map(stripPronoun)]);
}

// Strict but accent-forgiving: { result: 'correct' | 'wrong', other }, where `other`
// names the tense and person the learner typed instead, when it's another real form.
export function checkForm(input, inf, tense, person) {
  const { i } = personOf(person);
  const got = normalize(input);
  if (!got) return { result: 'wrong', other: null };
  if (accepted(inf, tense, i).has(got)) return { result: 'correct', other: null };
  for (const t of DRILL_TENSES) {
    for (let j = 0; j < 6; j++) {
      if (t === tense && j === i) continue;
      const forms = accepted(inf, t, j);
      if (forms.has(got)) return { result: 'wrong', other: { tense: t, person: j } };
    }
  }
  return { result: 'wrong', other: null };
}

// Plausible wrong answers for a multiple-choice question: the same person in other tenses.
export function distractors(inf, tense, person) {
  const { i } = personOf(person);
  const right = conjugate(inf, tense, i);
  const seen = new Set([normalize(right)]);
  const out = [];
  for (const t of DRILL_TENSES) {
    if (t === tense) continue;
    const f = conjugate(inf, t, i);
    if (!seen.has(normalize(f))) {
      seen.add(normalize(f));
      out.push(f);
    }
  }
  return out;
}
