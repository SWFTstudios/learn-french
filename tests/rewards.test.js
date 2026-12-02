import test from 'node:test';
import assert from 'node:assert/strict';
import { balance, earned, spent, buy, whyNot, CATALOG, freezesLeft, applyFreezes, chatTheme, ownedThemes, MAX_FREEZES, history } from '../public/js/rewards.js';
import { mergeState, sanitizeState } from '../public/js/merge.js';

const NOW = new Date('2026-03-10T12:00:00');
const day = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);
const item = (id) => CATALOG.find((i) => i.id === id);

test('XP can be spent and the total earned never goes down', () => {
  const s = { days: { a: 30, b: 40 } };
  assert.equal(balance(s), 70);
  assert.equal(whyNot(s, item('freeze')), '');
  assert.ok(buy(s, 'freeze'));
  assert.equal(earned(s), 70);
  assert.equal(spent(s), 50);
  assert.equal(balance(s), 20);
  assert.equal(buy(s, 'th.violet'), null, 'not enough XP');
  assert.match(whyNot(s, item('th.violet')), /100 XP to go/);
});

test('at most two freezes are held, and a colour is bought once', () => {
  const s = { days: { a: 1000 } };
  buy(s, 'freeze', 1);
  buy(s, 'freeze', 2);
  assert.equal(freezesLeft(s), MAX_FREEZES);
  assert.equal(buy(s, 'freeze', 3), null);
  assert.ok(buy(s, 'th.violet'));
  assert.equal(buy(s, 'th.violet'), null);
  assert.deepEqual(ownedThemes(s), ['blue', 'green', 'violet']);
});

test('a colour you have not bought falls back to blue', () => {
  assert.equal(chatTheme({ settings: { chatTheme: 'sunset' }, ledger: {} }), 'blue');
  assert.equal(chatTheme({ settings: { chatTheme: 'green' } }), 'green');
  assert.equal(chatTheme({ settings: { chatTheme: 'sunset' }, ledger: { 'th.sunset': { c: 120, t: 1 } } }), 'sunset');
});

test('a freeze covers a missed day, but only when it can save the streak', () => {
  const base = () => ({ days: { [day(3)]: 30, [day(2)]: 30 }, ledger: {}, frozen: {} }); // practised 3 and 2 days ago, missed yesterday
  const none = base();
  assert.equal(applyFreezes(none, NOW), 0, 'no freeze held');

  const one = base();
  one.ledger['fz.aaaa'] = { c: 50, t: 1 };
  assert.equal(applyFreezes(one, NOW), 1);
  assert.equal(one.frozen[day(1)], 'fz.aaaa');
  assert.equal(freezesLeft(one), 0);
  assert.equal(applyFreezes(one, NOW), 0, 'not spent twice');

  const gap = { days: { [day(6)]: 30 }, ledger: { 'fz.aaaa': { c: 50, t: 1 }, 'fz.bbbb': { c: 50, t: 2 } }, frozen: {} };
  assert.equal(applyFreezes(gap, NOW), 0, 'five missed days: two freezes cannot save it, so none are used');
  assert.equal(freezesLeft(gap), 2);

  const two = { days: { [day(3)]: 30 }, ledger: { 'fz.aaaa': { c: 50, t: 1 }, 'fz.bbbb': { c: 50, t: 2 } }, frozen: {} };
  assert.equal(applyFreezes(two, NOW), 2, 'two missed days, two freezes');
});

test('two devices merge without double-spending', () => {
  const a = { ledger: { 'fz.aaaa': { c: 50, t: 5 } }, frozen: {} };
  const b = { ledger: { 'fz.aaaa': { c: 50, t: 5 }, 'th.violet': { c: 120, t: 9 } }, frozen: { '2026-03-09': 'fz.aaaa' } };
  const m = mergeState(a, b);
  assert.deepEqual(Object.keys(m.ledger).sort(), ['fz.aaaa', 'th.violet']);
  assert.equal(m.frozen['2026-03-09'], 'fz.aaaa');
});

test('what a client sends for rewards is reduced to known shapes', () => {
  const s = sanitizeState({ ledger: { 'fz.abcd12': { c: 50, t: 1 }, 'th.violet': { c: 99999, t: 2 }, evil: { c: 1, t: 1 }, '__proto__': { c: 1 } }, frozen: { '2026-01-01': 'fz.abcd12', nope: 'x' } });
  assert.deepEqual(Object.keys(s.ledger).sort(), ['fz.abcd12', 'th.violet']);
  assert.equal(s.ledger['th.violet'].c, 1000, 'cost is capped');
  assert.deepEqual(Object.keys(s.frozen), ['2026-01-01']);
});

test('history lists purchases newest first, and which day a freeze covered', () => {
  const s = {
    ledger: { 'fz.aaaa': { c: 50, t: 5 }, 'th.violet': { c: 120, t: 9 }, 'fz.bbbb': { c: 50, t: 7 } },
    frozen: { '2026-03-09': 'fz.aaaa' },
  };
  const h = history(s);
  assert.deepEqual(h.map((r) => r.id), ['th.violet', 'fz.bbbb', 'fz.aaaa']);
  assert.equal(h[0].name, 'Violet bubbles');
  assert.equal(h[2].name, 'Streak freeze');
  assert.equal(h[2].usedOn, '2026-03-09');
  assert.equal(h[1].usedOn, null);
  assert.deepEqual(history({}), []);
});
