import { test } from 'node:test';
import assert from 'node:assert/strict';

import { conjugate, table, imperative, stems, gloss, hint, checkForm, distractors, isSupported, DRILL_VERBS, DRILL_TENSES, PERSONS, slug } from '../public/js/conjugate.js';
import { ITEMS, ITEM_BY_ID, TRACKS } from '../public/js/content.js';
import { buildSession, makeQuestion, pickType } from '../public/js/session.js';
import { GRAMMAR, GRAMMAR_GROUPS, GRAMMAR_BY_ID } from '../public/js/data/grammar.js';

const c = conjugate;
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// [infinitive, tense, person, expected]
const KNOWN = [
  // présent: irregulars
  ['être', 'present', 'je', 'je suis'], ['être', 'present', 'nous', 'nous sommes'], ['être', 'present', 'vous', 'vous êtes'], ['être', 'present', 'ils', 'ils sont'],
  ['avoir', 'present', 'je', "j'ai"], ['avoir', 'present', 'il', 'il a'], ['avoir', 'present', 'ils', 'ils ont'],
  ['aller', 'present', 'je', 'je vais'], ['aller', 'present', 'tu', 'tu vas'], ['aller', 'present', 'ils', 'ils vont'],
  ['faire', 'present', 'vous', 'vous faites'], ['faire', 'present', 'ils', 'ils font'], ['faire', 'present', 'nous', 'nous faisons'],
  ['pouvoir', 'present', 'je', 'je peux'], ['pouvoir', 'present', 'ils', 'ils peuvent'],
  ['vouloir', 'present', 'il', 'il veut'], ['vouloir', 'present', 'ils', 'ils veulent'],
  ['devoir', 'present', 'ils', 'ils doivent'], ['devoir', 'present', 'nous', 'nous devons'],
  ['savoir', 'present', 'je', 'je sais'], ['savoir', 'present', 'ils', 'ils savent'],
  ['venir', 'present', 'ils', 'ils viennent'], ['venir', 'present', 'il', 'il vient'],
  ['prendre', 'present', 'ils', 'ils prennent'], ['prendre', 'present', 'il', 'il prend'], ['prendre', 'present', 'nous', 'nous prenons'],
  ['dire', 'present', 'vous', 'vous dites'], ['voir', 'present', 'nous', 'nous voyons'], ['voir', 'present', 'ils', 'ils voient'],
  ['mettre', 'present', 'il', 'il met'], ['partir', 'present', 'je', 'je pars'], ['partir', 'present', 'il', 'il part'],
  ['connaître', 'present', 'il', 'il connaît'], ['connaître', 'present', 'nous', 'nous connaissons'],
  ['croire', 'present', 'nous', 'nous croyons'], ['boire', 'present', 'nous', 'nous buvons'], ['boire', 'present', 'ils', 'ils boivent'],
  ['tenir', 'present', 'ils', 'ils tiennent'],
  // présent: regular and spelling changes
  ['parler', 'present', 'tu', 'tu parles'], ['parler', 'present', 'ils', 'ils parlent'],
  ['finir', 'present', 'nous', 'nous finissons'], ['finir', 'present', 'il', 'il finit'], ['finir', 'present', 'ils', 'ils finissent'],
  ['vendre', 'present', 'il', 'il vend'], ['vendre', 'present', 'je', 'je vends'],
  ['manger', 'present', 'nous', 'nous mangeons'], ['manger', 'present', 'vous', 'vous mangez'],
  ['commencer', 'present', 'nous', 'nous commençons'], ['commencer', 'present', 'je', 'je commence'],
  ['appeler', 'present', 'je', "j'appelle"], ['appeler', 'present', 'nous', 'nous appelons'], ['appeler', 'present', 'ils', 'ils appellent'],
  ['acheter', 'present', 'il', 'il achète'], ['acheter', 'present', 'vous', 'vous achetez'],
  ['préférer', 'present', 'je', 'je préfère'], ['préférer', 'present', 'nous', 'nous préférons'], ['préférer', 'present', 'ils', 'ils préfèrent'],
  // families
  ['comprendre', 'present', 'ils', 'ils comprennent'], ['apprendre', 'present', 'je', "j'apprends"], ['devenir', 'present', 'il', 'il devient'],
  ['obtenir', 'futur', 'nous', 'nous obtiendrons'], ['permettre', 'passe-compose', 'il', 'il a permis'], ['promettre', 'present', 'je', 'je promets'],
  ['sortir', 'present', 'je', 'je sors'], ['dormir', 'present', 'il', 'il dort'], ['dormir', 'passe-compose', 'je', "j'ai dormi"],
  ['revenir', 'passe-compose', 'nous', 'nous sommes revenu(e)s'],
  // passé composé
  ['aller', 'passe-compose', 'je', 'je suis allé(e)'], ['aller', 'passe-compose', 'elle', 'elle est allée'], ['aller', 'passe-compose', 'il', 'il est allé'],
  ['aller', 'passe-compose', 'nous', 'nous sommes allé(e)s'], ['aller', 'passe-compose', 'vous', 'vous êtes allé(e)(s)'], ['aller', 'passe-compose', 'ils', 'ils sont allés'],
  ['aller', 'passe-compose', 'elles', 'elles sont allées'],
  ['être', 'passe-compose', 'je', "j'ai été"], ['avoir', 'passe-compose', 'il', 'il a eu'], ['faire', 'passe-compose', 'nous', 'nous avons fait'],
  ['devoir', 'passe-compose', 'je', "j'ai dû"], ['venir', 'passe-compose', 'tu', 'tu es venu(e)'], ['partir', 'passe-compose', 'ils', 'ils sont partis'],
  ['prendre', 'passe-compose', 'vous', 'vous avez pris'], ['mettre', 'passe-compose', 'je', "j'ai mis"], ['voir', 'passe-compose', 'je', "j'ai vu"],
  ['connaître', 'passe-compose', 'je', "j'ai connu"],
  ['savoir', 'passe-compose', 'il', 'il a su'], ['pouvoir', 'passe-compose', 'je', "j'ai pu"], ['boire', 'passe-compose', 'nous', 'nous avons bu'],
  ['croire', 'passe-compose', 'il', 'il a cru'], ['tenir', 'passe-compose', 'je', "j'ai tenu"], ['dire', 'passe-compose', 'elle', 'elle a dit'],
  ['finir', 'passe-compose', 'je', "j'ai fini"], ['vendre', 'passe-compose', 'il', 'il a vendu'],
  // imparfait
  ['être', 'imparfait', 'je', "j'étais"], ['être', 'imparfait', 'nous', 'nous étions'], ['avoir', 'imparfait', 'il', 'il avait'],
  ['faire', 'imparfait', 'je', 'je faisais'], ['manger', 'imparfait', 'je', 'je mangeais'], ['manger', 'imparfait', 'nous', 'nous mangions'],
  ['commencer', 'imparfait', 'il', 'il commençait'], ['commencer', 'imparfait', 'nous', 'nous commencions'], ['voir', 'imparfait', 'nous', 'nous voyions'],
  ['croire', 'imparfait', 'vous', 'vous croyiez'], ['boire', 'imparfait', 'je', 'je buvais'], ['finir', 'imparfait', 'ils', 'ils finissaient'],
  ['prendre', 'imparfait', 'tu', 'tu prenais'], ['aller', 'imparfait', 'je', "j'allais"], ['dire', 'imparfait', 'ils', 'ils disaient'],
  // futur simple
  ['aller', 'futur', 'nous', 'nous irons'], ['aller', 'futur', 'je', "j'irai"], ['être', 'futur', 'je', 'je serai'], ['avoir', 'futur', 'ils', 'ils auront'],
  ['faire', 'futur', 'tu', 'tu feras'], ['savoir', 'futur', 'je', 'je saurai'], ['pouvoir', 'futur', 'il', 'il pourra'], ['vouloir', 'futur', 'nous', 'nous voudrons'],
  ['devoir', 'futur', 'vous', 'vous devrez'], ['venir', 'futur', 'je', 'je viendrai'], ['voir', 'futur', 'nous', 'nous verrons'], ['tenir', 'futur', 'il', 'il tiendra'],
  ['parler', 'futur', 'je', 'je parlerai'], ['finir', 'futur', 'ils', 'ils finiront'], ['vendre', 'futur', 'nous', 'nous vendrons'], ['prendre', 'futur', 'je', 'je prendrai'],
  ['boire', 'futur', 'je', 'je boirai'], ['connaître', 'futur', 'il', 'il connaîtra'], ['appeler', 'futur', 'je', "j'appellerai"], ['acheter', 'futur', 'nous', 'nous achèterons'],
  ['préférer', 'futur', 'je', 'je préférerai'], ['partir', 'futur', 'tu', 'tu partiras'], ['mettre', 'futur', 'ils', 'ils mettront'], ['dire', 'futur', 'il', 'il dira'],
  // conditionnel
  ['vouloir', 'conditionnel', 'je', 'je voudrais'], ['pouvoir', 'conditionnel', 'tu', 'tu pourrais'], ['devoir', 'conditionnel', 'vous', 'vous devriez'],
  ['être', 'conditionnel', 'il', 'il serait'], ['avoir', 'conditionnel', 'je', "j'aurais"], ['aller', 'conditionnel', 'nous', 'nous irions'],
  ['faire', 'conditionnel', 'ils', 'ils feraient'], ['aimer', 'conditionnel', 'je', "j'aimerais"], ['savoir', 'conditionnel', 'je', 'je saurais'],
  // subjonctif
  ['faire', 'subjonctif', 'il', "qu'il fasse"], ['être', 'subjonctif', 'nous', 'que nous soyons'], ['être', 'subjonctif', 'je', 'que je sois'],
  ['avoir', 'subjonctif', 'je', "que j'aie"], ['avoir', 'subjonctif', 'il', "qu'il ait"], ['aller', 'subjonctif', 'je', "que j'aille"], ['aller', 'subjonctif', 'nous', 'que nous allions'],
  ['pouvoir', 'subjonctif', 'je', 'que je puisse'], ['vouloir', 'subjonctif', 'ils', "qu'ils veuillent"], ['vouloir', 'subjonctif', 'nous', 'que nous voulions'],
  ['savoir', 'subjonctif', 'tu', 'que tu saches'], ['devoir', 'subjonctif', 'je', 'que je doive'], ['devoir', 'subjonctif', 'nous', 'que nous devions'],
  ['venir', 'subjonctif', 'il', "qu'il vienne"], ['venir', 'subjonctif', 'vous', 'que vous veniez'], ['prendre', 'subjonctif', 'je', 'que je prenne'],
  ['prendre', 'subjonctif', 'nous', 'que nous prenions'], ['dire', 'subjonctif', 'tu', 'que tu dises'], ['voir', 'subjonctif', 'nous', 'que nous voyions'],
  ['voir', 'subjonctif', 'il', "qu'il voie"], ['boire', 'subjonctif', 'ils', "qu'ils boivent"], ['boire', 'subjonctif', 'nous', 'que nous buvions'],
  ['croire', 'subjonctif', 'je', 'que je croie'], ['partir', 'subjonctif', 'je', 'que je parte'], ['finir', 'subjonctif', 'il', "qu'il finisse"],
  ['parler', 'subjonctif', 'nous', 'que nous parlions'], ['vendre', 'subjonctif', 'je', 'que je vende'], ['connaître', 'subjonctif', 'je', 'que je connaisse'],
  ['mettre', 'subjonctif', 'il', "qu'il mette"], ['tenir', 'subjonctif', 'ils', "qu'ils tiennent"], ['manger', 'subjonctif', 'nous', 'que nous mangions'],
  ['appeler', 'subjonctif', 'je', "que j'appelle"], ['appeler', 'subjonctif', 'nous', 'que nous appelions'],
  // compound and periphrastic tenses
  ['aller', 'plus-que-parfait', 'je', "j'étais allé(e)"], ['faire', 'plus-que-parfait', 'il', 'il avait fait'],
  ['faire', 'conditionnel-passe', 'je', "j'aurais fait"], ['venir', 'conditionnel-passe', 'elle', 'elle serait venue'], ['devoir', 'conditionnel-passe', 'je', "j'aurais dû"],
  ['partir', 'futur-proche', 'nous', 'nous allons partir'], ['aller', 'futur-proche', 'je', 'je vais aller'],
];

test('the engine produces known forms', () => {
  for (const [inf, tense, person, want] of KNOWN) {
    assert.equal(c(inf, tense, person), want, `${inf} ${tense} ${person}`);
  }
});

test('persons can be indexes or pronouns', () => {
  assert.equal(c('être', 'present', 0), 'je suis');
  assert.equal(c('être', 'present', 5), 'ils sont');
  assert.equal(c('être', 'present', 'on'), 'on est');
  assert.equal(c('aller', 'passe-compose', 'on'), 'on est allé');
  assert.deepEqual(PERSONS, ['je', 'tu', 'il', 'nous', 'vous', 'ils']);
  assert.throws(() => c('être', 'present', 'ce'));
  assert.throws(() => c('être', 'passé simple', 'je'));
});

test('unknown and unsupported verbs throw rather than guess', () => {
  assert.throws(() => c('naître', 'present', 'je'));
  assert.throws(() => c('jeter', 'present', 'je'));
  assert.throws(() => c('payer', 'present', 'je'));
  assert.equal(isSupported('parler'), true);
  assert.equal(isSupported('ouvrir'), false);
  assert.equal(c('aimer', 'present', 'je'), "j'aime");
  assert.equal(c('habiter', 'imparfait', 'je'), "j'habitais");
  assert.equal(c('arriver', 'passe-compose', 'elle'), 'elle est arrivée');
  assert.equal(c('descendre', 'passe-compose', 'ils'), 'ils sont descendus');
});

test('every drill verb conjugates in every drill tense without gaps', () => {
  for (const v of DRILL_VERBS) {
    for (const t of DRILL_TENSES) {
      const forms = table(v, t);
      assert.equal(forms.length, 6);
      for (const f of forms) assert.ok(f && !/undefined|null/.test(f), `${v} ${t}: ${f}`);
      assert.ok(gloss(v, t, 3), `${v} ${t} has an English gloss`);
      assert.ok(hint(v, t), `${v} ${t} has a hint`);
    }
  }
});

test('impératif and stems', () => {
  assert.deepEqual(imperative('parler'), ['parle', 'parlons', 'parlez']);
  assert.deepEqual(imperative('aller'), ['va', 'allons', 'allez']);
  assert.deepEqual(imperative('être'), ['sois', 'soyons', 'soyez']);
  assert.deepEqual(imperative('avoir'), ['aie', 'ayons', 'ayez']);
  assert.deepEqual(imperative('faire'), ['fais', 'faisons', 'faites']);
  assert.deepEqual(imperative('finir'), ['finis', 'finissons', 'finissez']);
  assert.equal(imperative('pouvoir'), null);
  const s = stems('venir');
  assert.equal(s.fut, 'viendr');
  assert.equal(s.pp, 'venu');
  assert.equal(s.aux, 'être');
  assert.equal(s.imp, 'ven');
  assert.equal(stems('être').imp, 'ét');
});

test('English glosses read naturally', () => {
  assert.equal(gloss('aller', 'futur', 'nous'), 'we will go');
  assert.equal(gloss('être', 'present', 'je'), 'I am');
  assert.equal(gloss('être', 'imparfait', 'nous'), 'we were');
  assert.equal(gloss('vouloir', 'conditionnel', 'je'), 'I would like');
  assert.equal(gloss('devoir', 'conditionnel', 'tu'), 'you should');
  assert.equal(gloss('faire', 'present', 'il'), 'he/she does');
  assert.equal(gloss('savoir', 'passe-compose', 'je'), 'I found out');
});

test('typed forms: accents optional, pronoun optional, agreement either way, but strict on the ending', () => {
  const ok = (input, ...args) => assert.equal(checkForm(input, ...args).result, 'correct', input);
  const no = (input, ...args) => assert.equal(checkForm(input, ...args).result, 'wrong', input);
  ok('nous irons', 'aller', 'futur', 'nous');
  ok('irons', 'aller', 'futur', 'nous');
  ok('Nous irons.', 'aller', 'futur', 'nous');
  ok('je suis allee', 'aller', 'passe-compose', 'je');
  ok('je suis allé', 'aller', 'passe-compose', 'je');
  ok('vous etes alles', 'aller', 'passe-compose', 'vous');
  ok('vous êtes allée', 'aller', 'passe-compose', 'vous');
  ok('elle est allée', 'aller', 'passe-compose', 'il');
  ok("que j'aille", 'aller', 'subjonctif', 'je');
  ok('aille', 'aller', 'subjonctif', 'je');
  ok('il connait', 'connaître', 'present', 'il');
  ok('nous commencons', 'commencer', 'present', 'nous');
  no('je parlerais', 'parler', 'futur', 'je'); // one letter, different tense
  no('nous allons', 'aller', 'imparfait', 'nous');
  no('vous faisez', 'faire', 'present', 'vous');
  no('', 'faire', 'present', 'vous');
  assert.deepEqual(checkForm('nous irions', 'aller', 'futur', 'nous').other, { tense: 'conditionnel', person: 3 });
  assert.deepEqual(checkForm('allons', 'aller', 'imparfait', 'nous').other, { tense: 'present', person: 3 });
});

test('distractors are other real forms, never the answer', () => {
  for (const v of DRILL_VERBS) {
    for (const t of DRILL_TENSES) {
      for (let p = 0; p < 6; p++) {
        const right = c(v, t, p);
        const d = distractors(v, t, p);
        assert.ok(d.length >= 3, `${v} ${t} ${p}`);
        assert.ok(!d.includes(right));
        assert.equal(new Set(d).size, d.length);
      }
    }
  }
});

test('conjugation drill items have stable ids and live in tracks', () => {
  const conj = ITEMS.filter((i) => i.kind === 'conj');
  assert.equal(conj.length, DRILL_VERBS.length * DRILL_TENSES.length * 6);
  const it = ITEM_BY_ID.get('conj.aller.futur.nous');
  assert.ok(it);
  assert.equal(it.fr, 'nous irons');
  assert.equal(it.en, 'we will go');
  assert.equal(it.prompt, 'aller · futur simple · nous');
  assert.equal(ITEM_BY_ID.get('conj.etre.subjonctif.nous').fr, 'que nous soyons');
  assert.equal(ITEM_BY_ID.get(`conj.${slug('connaître')}.present.il`).fr, 'il connaît');
  const tenseTracks = TRACKS.filter((t) => t.group === 'Conjugation' && !t.hidden);
  assert.equal(tenseTracks.length, DRILL_TENSES.length);
  for (const v of DRILL_VERBS) assert.ok(TRACKS.some((t) => t.id === `conj-verb:${slug(v)}`), v);
});

test('a conjugation session picks forms first, then asks you to type them', () => {
  const steps = buildSession({ cards: {}, track: 'conj-tense:futur', rand: seeded(4) });
  assert.equal(steps.length, 6);
  assert.ok(steps.every((s) => s.type === 'conj-pick' && s.item.kind === 'conj'));
  for (const s of steps) {
    assert.equal(s.options.filter((o) => o === s.answer).length, 1);
    assert.ok(s.options.length === 4);
  }
  const item = ITEM_BY_ID.get('conj.faire.present.vous');
  assert.equal(pickType(item, { reps: 2 }), 'conj');
  assert.equal(makeQuestion(item, 'conj').answer, 'vous faites');
  // Other items' meaning questions never borrow conjugation glosses as distractors.
  const p = ITEMS.find((i) => i.kind === 'pattern');
  for (let k = 0; k < 20; k++) {
    const q = makeQuestion(p, 'meaning', { rand: seeded(k + 1) });
    assert.ok(q.options.every((o) => !ITEMS.some((x) => x.kind === 'conj' && x.en === o)));
  }
});

test('grammar content is complete and links to real drills', () => {
  const trackIds = new Set(TRACKS.map((t) => t.id));
  assert.equal(GRAMMAR_GROUPS.length, 4);
  const ids = GRAMMAR.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const g of GRAMMAR_GROUPS) assert.ok(!GRAMMAR_BY_ID.has(g.id), `group id ${g.id} clashes with an item`);
  for (const g of GRAMMAR) {
    assert.ok(g.title && g.line, g.id);
    assert.ok(GRAMMAR_GROUPS.some((x) => x.id === g.group), g.id);
    if (g.drill) assert.ok(trackIds.has(g.drill.track), `${g.id}: ${g.drill.track}`);
    for (const ex of g.examples || []) assert.ok(ex.fr && ex.en, `${g.id} example`);
  }
  const tenses = GRAMMAR.filter((g) => g.group === 'tenses');
  assert.equal(tenses.length, 10);
  for (const t of tenses) {
    assert.ok(t.use && t.build && t.endings && t.signals?.length && t.trap, t.id);
    assert.ok(t.examples.length >= 2, t.id);
  }
  const verbs = GRAMMAR.filter((g) => g.group === 'verbs');
  assert.equal(verbs.length, 18);
  for (const v of verbs) assert.ok(isSupported(v.verb), v.verb);
  for (const v of verbs) for (const f of v.family || []) assert.ok(isSupported(f), `${v.verb} family: ${f}`);
});
