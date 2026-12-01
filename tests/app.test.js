import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FUNCTIONS, FN_BY_ID, PATTERNS, REGISTERS } from '../public/js/data/functions.js';
import { WORDS } from '../public/js/data/words.js';
import { UPGRADES } from '../public/js/data/upgrades.js';
import { DIALOGUES, parseLine, plainText, dialogueSpans } from '../public/js/data/dialogues.js';
import { SCENARIOS } from '../public/js/data/scenarios.js';
import { SPEAKING_PROMPTS } from '../public/js/data/prompts.js';
import { ITEMS, TRACKS } from '../public/js/content.js';
import { checkTyped, normalize, variants, core } from '../public/js/answer.js';
import { newCard, schedule, DAY, MINUTE } from '../public/js/srs.js';
import { buildSession, makeQuestion, clozeOf, pickType } from '../public/js/session.js';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('every practice item has a unique id', () => {
  const ids = ITEMS.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('patterns are complete', () => {
  for (const p of PATTERNS) {
    assert.ok(p.fr && p.en, p.id);
    assert.ok(REGISTERS[p.reg], `${p.id} register`);
    assert.ok(p.ex.fr && p.ex.en, `${p.id} example`);
    assert.ok(FN_BY_ID.has(p.fn), `${p.id} function`);
  }
  for (const f of FUNCTIONS) assert.ok(PATTERNS.filter((p) => p.fn === f.id).length >= 10, `${f.id} has at least 10 phrases`);
});

test('words and upgrades are complete', () => {
  for (const w of WORDS) assert.ok(w.fr && w.en && w.ex.fr && REGISTERS[w.reg], w.id);
  for (const u of UPGRADES) assert.ok(u.plain && u.en && u.natural.length && u.refined.length, u.id);
});

test('dialogue markup uses known moves and parses cleanly', () => {
  for (const d of DIALOGUES) {
    for (const [who, fr, en] of d.lines) {
      assert.ok(d.speakers[who], `${d.id}: speaker ${who}`);
      assert.ok(en, `${d.id}: translation`);
      assert.ok(!/[[\]]/.test(plainText(fr)), `${d.id}: unbalanced markup in "${fr}"`);
      for (const s of parseLine(fr)) if (s.fn) assert.ok(FN_BY_ID.has(s.fn), `${d.id}: unknown move "${s.fn}"`);
    }
    assert.ok(dialogueSpans(d).length >= 8, `${d.id} has enough moves to spot`);
  }
});

test('parseLine splits marked spans', () => {
  assert.deepEqual(parseLine('[react:Ah bon ?] Et [story:du coup], quoi ?'), [
    { text: 'Ah bon ?', fn: 'react' },
    { text: ' Et ' },
    { text: 'du coup', fn: 'story' },
    { text: ', quoi ?' },
  ]);
});

test('scenarios and prompts reference real moves', () => {
  for (const s of SCENARIOS) {
    assert.ok(s.opener.fr && s.persona && s.setting, s.id);
    for (const f of s.targets) assert.ok(FN_BY_ID.has(f), `${s.id}: ${f}`);
  }
  for (const p of SPEAKING_PROMPTS) for (const f of p.fns) assert.ok(FN_BY_ID.has(f), `${p.id}: ${f}`);
});

test('tracks only contain existing items', () => {
  const ids = new Set(ITEMS.map((i) => i.id));
  for (const t of TRACKS) for (const id of t.ids) assert.ok(ids.has(id), `${t.id}: ${id}`);
});

test('typed answers are forgiving', () => {
  assert.equal(checkTyped('ca alors', ['Ça alors !']), 'correct');
  assert.equal(checkTyped("j'ai hate", ["J'ai hâte (de…)"]), 'correct');
  assert.equal(checkTyped("j'ai hâte de", ["J'ai hâte (de…)"]), 'correct');
  assert.equal(checkTyped('je suis soulagee', ['Je suis soulagé(e).']), 'correct');
  assert.equal(checkTyped('je suis soulage', ['Je suis soulagé(e).']), 'correct');
  assert.equal(checkTyped('ben', ['Bah… / Ben…']), 'correct');
  assert.equal(checkTyped('ca te dirait de', ['Ça te dirait de… ?']), 'correct');
  assert.equal(checkTyped('je suis entierment daccord', ["Je suis entièrement d'accord."]), 'typo');
  assert.equal(checkTyped('pas du tout', ['Pas forcément.']), 'wrong');
  assert.equal(checkTyped('', ['Ah bon ?']), 'wrong');
});

test('normalize and variants', () => {
  assert.equal(normalize("C'est-à-dire ?"), 'c est a dire');
  assert.equal(normalize('Œuvre'), 'oeuvre');
  assert.deepEqual(variants('Tu es partant(e) ?').sort(), ['Tu es partant ?', 'Tu es partante ?'].sort());
  assert.equal(core('Ça te dirait de… ?'), 'Ça te dirait de');
  assert.equal(core('Oh, le pauvre ! / Oh, la pauvre !'), 'Oh, le pauvre');
});

test('scheduler spaces reviews out and resets on a miss', () => {
  const now = 0;
  let c = newCard('x', now);
  c = schedule(c, 2, now, () => 0.5);
  assert.equal(c.due, now + 1 * DAY);
  c = schedule(c, 2, now, () => 0.5);
  assert.equal(c.due, now + 3 * DAY);
  c = schedule(c, 2, now, () => 0.5);
  assert.ok(c.interval > 6);
  c = schedule(c, 0, now);
  assert.equal(c.reps, 0);
  assert.equal(c.due, now + 10 * MINUTE);
  assert.equal(c.lapses, 1);
});

test('cloze finds the phrase in its example', () => {
  const p = PATTERNS.find((x) => x.id === 'story.4');
  const c = clozeOf(p);
  assert.equal(c.answer, 'du coup');
  assert.equal(c.before + c.answer + c.after, p.ex.fr);
  // Most items should be usable as a cloze.
  // Conjugation forms are drilled by their own question types, never as clozes.
  const phrases = ITEMS.filter((i) => i.kind !== 'upgrade' && i.kind !== 'conj');
  const ok = phrases.filter((i) => clozeOf(i)).length;
  assert.ok(ok / phrases.length > 0.6, `only ${ok} clozes`);
});

test('multiple-choice questions include the answer exactly once', () => {
  const rand = seeded(7);
  for (const item of ITEMS.slice(0, 120)) {
    for (const type of ['meaning', ...(item.kind === 'pattern' ? ['function'] : []), ...(clozeOf(item) ? ['cloze'] : [])]) {
      if (type === 'meaning' && !item.en) continue;
      const q = makeQuestion(item, type, { rand });
      assert.equal(q.options.filter((o) => o === q.answer).length, 1, `${item.id} ${type}`);
      assert.ok(q.options.length >= 2, `${item.id} ${type} options`);
    }
  }
});

test('sessions put due reviews in and teach new items with an intro first', () => {
  const now = 10 * DAY;
  const cards = { 'react.1': { ...newCard('react.1', 0), reps: 2, interval: 3, due: now - 1, last: 0 } };
  const steps = buildSession({ cards, track: 'fn:agree', now, rand: seeded(3) });
  assert.ok(steps.some((s) => s.id === 'react.1' && s.type !== 'intro'));
  const firstAgree = steps.findIndex((s) => s.id === 'agree.1');
  assert.equal(steps[firstAgree].type, 'intro');
  assert.notEqual(steps[firstAgree + 1].type, 'intro');
  assert.equal(steps.filter((s) => s.type === 'intro').length, 5);
});

test('upgrades are drilled as upgrades', () => {
  const u = ITEMS.find((i) => i.kind === 'upgrade');
  assert.equal(pickType(u, null), 'upgrade');
});

test('intention patterns preserve distinct meanings and are available in practice', () => {
  const track = TRACKS.find((t) => t.id === 'fn:intent');
  assert.ok(track);
  assert.equal(track.ids.length, 14);
  for (const id of track.ids) {
    const p = ITEMS.find((i) => i.id === id);
    assert.equal(p.fn, 'intent');
    assert.ok(p.note);
    assert.ok(clozeOf(p), id);
  }
  const session = buildSession({ cards: {}, track: 'fn:intent', rand: seeded(9) });
  assert.equal(session.filter((s) => s.type === 'intro').length, 5);
  const dialogue = DIALOGUES.find((d) => d.id === 'appel-manque');
  assert.ok(dialogueSpans(dialogue).some((s) => s.fn === 'intent'));
});

import { SCENES } from '../public/js/data/scenes.js';
import { buildSprint } from '../public/js/views/sprint.js';

test('scenes are complete and their contrasts are answerable', () => {
  const ids = new Set(PATTERNS.map((p) => p.id));
  for (const s of SCENES) {
    assert.equal(s.options.filter((o) => o.kind === 'best').length, 1, `${s.id}: one natural default`);
    assert.ok(s.options.some((o) => o.kind === 'shift'), `${s.id}: at least one meaning-changing alternative`);
    assert.equal(s.options.filter((o) => o.fr === s.contrast.answer).length, 1, `${s.id}: contrast answer is an option`);
    assert.ok(s.dialogue.some(([who]) => who === s.you), `${s.id}: the learner has a line`);
    assert.ok(s.transfer.length >= 2, `${s.id}: transfer prompts`);
    for (const id of s.patterns) assert.ok(ids.has(id), `${s.id}: unknown pattern ${id}`);
  }
});

test('a sprint runs scene steps then ear training, with answerable ear questions', () => {
  const { steps, scene } = buildSprint({ sceneId: 'regret', rand: seeded(5) });
  assert.equal(scene.id, 'regret');
  const types = steps.map((s) => s.type);
  assert.ok(types.indexOf('scene-say') < types.indexOf('scene-reveal'));
  assert.ok(types.indexOf('scene-reveal') < types.indexOf('scene-contrast'));
  assert.equal(types.filter((t) => t === 'scene-transfer').length, scene.transfer.length);
  const ears = steps.filter((s) => s.type === 'ear');
  assert.equal(ears.length, 3);
  for (const e of ears) {
    assert.equal(e.options.filter((o) => o === e.target.text).length, 1);
    assert.equal(new Set(e.options.map((o) => o.toLowerCase())).size, e.options.length);
  }
});
