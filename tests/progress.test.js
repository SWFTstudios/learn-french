// The fluency forecast, the placement-test plan, streaks on the calendar, chat highlights,
// and how the new progress data syncs.

import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { forecast, pace, position, testPlan, streakMap, streaks, streakMilestones, heat, roughly, addDays, dayMinutes, HOURS, XP_PER_MIN } = await import('../public/js/forecast.js');
const { findSpans, fold } = await import('../public/js/highlight.js');
const { state } = await import('../public/js/store.js');
const { mergeState, sanitizeState, canon } = await import('../public/js/merge.js');

const TODAY = '2026-12-01';
const at = (key) => new Date(`${key}T12:00:00`).getTime();

// Practised `minutes` a day for the `n` days before today.
function learner({ n = 14, minutes = 30, placed = null, level = 'B1' } = {}) {
  const days = {};
  const studyTime = {};
  for (let i = 1; i <= n; i++) {
    const k = addDays(TODAY, -i);
    days[k] = 20;
    studyTime[k] = minutes;
  }
  return { days, studyTime, settings: { level, goal: 30 }, placements: placed ? [{ id: 'p', at: at(placed.date), report: { level: placed.level, band: placed.band || 'mid' } }] : [], plan: {} };
}

test('minutes a day: measured time, or an estimate from XP for older days', () => {
  assert.equal(dayMinutes({ days: { [TODAY]: 40 }, studyTime: {} }, TODAY), 40 / XP_PER_MIN);
  assert.equal(dayMinutes({ days: { [TODAY]: 40 }, studyTime: { [TODAY]: 25 } }, TODAY), 25);
});

test('pace counts rest days, and only the last two weeks', () => {
  const s = learner({ n: 30, minutes: 30 });
  for (let i = 1; i <= 14; i += 2) {
    const k = addDays(TODAY, -i);
    delete s.days[k];
    delete s.studyTime[k];
  }
  assert.equal(pace(s, TODAY).minutes, 15, 'every other day at 30 min is 15 a day');
  assert.equal(pace({ days: {}, studyTime: {} }, TODAY).minutes, 0);
  // A brand-new learner's first day counts as their pace.
  assert.equal(pace({ days: { [TODAY]: 40 }, studyTime: { [TODAY]: 12 } }, TODAY).minutes, 12);
});

test('position: a placement result plus the practice since', () => {
  const s = learner({ n: 10, minutes: 60, placed: { date: addDays(TODAY, -10), level: 'B1', band: 'mid' } });
  const p = position(s, TODAY);
  assert.equal(p.measured, true);
  assert.equal(p.level, 'B1');
  const mid = HOURS.B1 + 0.5 * (HOURS.B2 - HOURS.B1);
  assert.ok(Math.abs(p.hours - (mid + 10)) < 0.01, '10 hours of practice since the test');
  const guess = position(learner({ level: 'B2' }), TODAY);
  assert.equal(guess.measured, false);
  assert.equal(guess.level, 'B2');
});

test('forecast: faster practice means an earlier date; levels come in order', () => {
  const s = learner({ placed: { date: addDays(TODAY, -3), level: 'B1' } });
  const slow = forecast(s, TODAY, { minutesPerDay: 15 });
  const fast = forecast(s, TODAY, { minutesPerDay: 60 });
  assert.equal(slow.target, 'C1');
  assert.deepEqual(slow.milestones.map((m) => m.level), ['B2', 'C1']);
  assert.ok(fast.fluent.days < slow.fluent.days);
  assert.ok(Math.abs(slow.fluent.days / fast.fluent.days - 4) < 0.05, 'four times the time, a quarter of the days');
  assert.ok(slow.milestones[0].date < slow.milestones[1].date);
  assert.equal(forecast(s, TODAY, { minutesPerDay: 0 }).fluent.date, null, 'no pace, no date');
  assert.equal(forecast(s, TODAY, { target: 'B2' }).milestones.length, 1);
  const c2 = learner({ placed: { date: TODAY, level: 'C2' } });
  assert.equal(forecast(c2, TODAY).reached, true);
});

test('rough durations, never false precision', () => {
  assert.equal(roughly(5), 'about 5 days');
  assert.equal(roughly(30), 'about 4 weeks');
  assert.equal(roughly(400), 'about 13 months');
  assert.equal(roughly(1300), 'about 3.5 years');
  assert.equal(roughly(null), null);
});

test('placement plan: now if never tested; then by level-up or monthly; never too soon; your day wins', () => {
  assert.equal(testPlan(learner(), TODAY).date, TODAY);

  const recent = learner({ minutes: 20, placed: { date: addDays(TODAY, -3), level: 'B1', band: 'low' } });
  const plan = testPlan(recent, TODAY);
  assert.equal(plan.date, addDays(TODAY, -3 + 30), 'monthly check-in when the next level is further off');
  assert.equal(plan.chosen, false);

  // Close to the next level: tested when you should get there, but at least two weeks after the last test.
  const close = learner({ minutes: 120, placed: { date: addDays(TODAY, -2), level: 'B1', band: 'high' } });
  const p2 = testPlan(close, TODAY);
  assert.ok(p2.date >= addDays(TODAY, -2 + 14) && p2.date < addDays(TODAY, -2 + 30));
  assert.match(p2.reason, /reaching B2/);

  // Long overdue: today.
  assert.equal(testPlan(learner({ placed: { date: addDays(TODAY, -90), level: 'B1' } }), TODAY).date, TODAY);

  // The learner picks a day: it wins, until they take a test after picking it.
  recent.plan = { testDate: addDays(TODAY, 5), testSetAt: at(TODAY) };
  assert.deepEqual([testPlan(recent, TODAY).date, testPlan(recent, TODAY).chosen], [addDays(TODAY, 5), true]);
  recent.placements.push({ id: 'q', at: at(TODAY) + 1000, report: { level: 'B2', band: 'low' } });
  assert.equal(testPlan(recent, TODAY).chosen, false);
});

test('streaks: runs, current and best, and future milestones', () => {
  const days = {};
  for (const i of [1, 2, 3, 4, 5]) days[addDays(TODAY, -i)] = 10; // current: 5 days up to yesterday
  for (const i of [10, 11, 12, 13, 14, 15, 16, 17]) days[addDays(TODAY, -i)] = 10; // an older 8-day run
  const s = { days };
  const map = streakMap(s);
  assert.deepEqual(map[addDays(TODAY, -1)], { n: 5, len: 5, start: false, end: true });
  assert.equal(map[addDays(TODAY, -17)].start, true);
  assert.deepEqual(streaks(s, TODAY), { current: 5, best: 8, todayDone: false });
  // Practise today → day 7 is in 2 more days.
  assert.deepEqual(streakMilestones(s, TODAY, 2), [{ n: 7, date: addDays(TODAY, 1) }, { n: 14, date: addDays(TODAY, 8) }]);
  s.days[TODAY] = 5;
  assert.equal(streaks(s, TODAY).current, 6);
  assert.deepEqual(streakMilestones(s, TODAY, 1), [{ n: 7, date: addDays(TODAY, 1) }]);
  assert.deepEqual([1, 3, 7, 14, 30].map(heat), [1, 2, 3, 4, 5]);
});

test('chat highlights: course phrases found as you type, with or without accents', () => {
  assert.equal(fold('Ça t’Œ'), "ca t'œ");
  const text = 'Salut ! ca te dirait de venir ? Du coup on se voit. Il fait coupable.';
  const spans = findSpans(text);
  const found = spans.map((s) => text.slice(s.start, s.end));
  assert.ok(found.includes('ca te dirait de'));
  assert.ok(found.includes('Du coup'));
  assert.ok(!found.some((f) => /coupable/.test(f)), 'whole words only');
  // The coach's moves come first and aren't double-highlighted.
  const withMove = findSpans(text, [{ text: 'Du coup', fn: 'story' }]);
  assert.equal(withMove.filter((s) => text.slice(s.start, s.end) === 'Du coup').length, 1);
  assert.equal(withMove.find((s) => text.slice(s.start, s.end) === 'Du coup').kind, 'move');
  // Phrases in your reviews are marked as ones you're learning.
  const id = spans.find((s) => text.slice(s.start, s.end) === 'Du coup').id;
  state.cards[id] = { id };
  assert.equal(findSpans(text).find((s) => s.id === id).learning, true);
  delete state.cards[id];
});

test('study time and the test plan sync between devices', () => {
  const phone = { studyTime: { [TODAY]: 12 }, plan: { testDate: '2026-12-20', testSetAt: 5, setAt: 5, target: 'B2' } };
  const laptop = { studyTime: { [TODAY]: 20, '2026-11-30': 8 }, plan: { testDate: null, testSetAt: 0, setAt: 2, target: 'C1' } };
  const m = mergeState(phone, laptop);
  assert.deepEqual(m.studyTime, { [TODAY]: 20, '2026-11-30': 8 });
  assert.deepEqual(m.plan, phone.plan, 'the most recent choice wins');
  assert.equal(canon(mergeState(m, laptop)), canon(m));
  assert.equal(canon(mergeState(phone, laptop)), canon(mergeState(laptop, phone)));
  assert.deepEqual(sanitizeState({ plan: { testDate: 'soon', target: 'Z9', evil: 1 } }).plan, { testDate: null, testSetAt: 0, setAt: 0, target: 'C1' });
});
