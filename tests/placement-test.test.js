import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../public/js/data/placement-items.js';
import { createTest, estimate, levelOf, plannedQuestions, LEVELS } from '../public/js/placement-test.js';

// A deterministic random source, so the simulations are repeatable.
const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

test('the bank is well formed: 16 per level, four distinct options, ids unique', () => {
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (let level = 1; level <= 5; level++) {
    const here = ITEMS.filter((i) => i.level === level);
    assert.equal(here.length, 16, `level ${level}`);
    for (const skill of ['vocab', 'grammar', 'reading']) assert.ok(here.some((i) => i.skill === skill), `${level} ${skill}`);
  }
  for (const i of ITEMS) {
    assert.equal(i.options.length, 4, i.id);
    assert.equal(new Set(i.options).size, 4, `${i.id} has duplicate options`);
    if (i.skill === 'reading') assert.ok(i.passage, i.id);
  }
});

test('the time chosen sets how many questions are asked', () => {
  assert.ok(plannedQuestions(3) < plannedQuestions(5));
  assert.ok(plannedQuestions(5) < plannedQuestions(10));
  assert.ok(plannedQuestions(15) <= ITEMS.length);
});

// A simulated learner whose chance of a right answer follows the same curve as the test assumes.
function simulate(trueTheta, minutes, seed) {
  const rng = seeded(seed);
  const t = createTest({ minutes, rng });
  while (t.next()) {
    const p = 0.25 + 0.75 / (1 + Math.exp(-1.7 * (trueTheta - t.current.level)));
    const right = rng() < p;
    t.answer(right ? t.current.order.findIndex((o) => o.right) : t.current.order.findIndex((o) => !o.right));
  }
  return t.report();
}

test('it places simulated learners at their level: usually exact, almost never off by two', () => {
  const need = { 3: 0.6, 5: 0.68, 10: 0.82 }; // longer tests are more exact
  for (const minutes of [3, 5, 10]) {
    let exact = 0;
    let within = 0;
    let runs = 0;
    for (let level = 1; level <= 5; level++) {
      for (let seed = 1; seed <= 60; seed++) {
        const off = Math.abs(LEVELS.indexOf(simulate(level, minutes, seed * 7 + level).level) - (level - 1));
        if (off === 0) exact++;
        if (off <= 1) within++;
        runs++;
      }
    }
    assert.ok(exact / runs >= need[minutes], `${minutes} min: ${exact}/${runs} exact`);
    assert.ok(within / runs >= 0.96, `${minutes} min: ${within}/${runs} within one level`);
  }
});

test('more answers mean a tighter estimate, and the estimate moves the right way', () => {
  const item = (level) => ({ level });
  const few = estimate([{ item: item(3), ok: true }, { item: item(4), ok: false }]);
  const many = estimate(Array.from({ length: 12 }, (_, i) => ({ item: item(3 + (i % 2)), ok: i % 2 === 0 })));
  assert.ok(many.sd < few.sd);
  assert.ok(estimate([{ item: item(4), ok: true }, { item: item(5), ok: true }]).theta > estimate([{ item: item(1), ok: false }, { item: item(2), ok: false }]).theta);
  assert.equal(levelOf(0.5).level, 'A1');
  assert.equal(levelOf(6.4).level, 'C1');
});

test('too few answers is flagged, and "I don’t know" counts as a miss', () => {
  const t = createTest({ minutes: 3, rng: seeded(3) });
  for (let i = 0; i < 3; i++) {
    t.next();
    t.answer(null);
  }
  assert.equal(t.enough(), false);
  assert.equal(t.report().correct, 0);
  assert.equal(t.report().missed.length, 3);
  assert.equal(t.report().confidence, 'low');
});
