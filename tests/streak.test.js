import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestStreak, monthGrid } from '../public/js/views/streak.js';

test('best streak is the longest run of consecutive days with XP', () => {
  assert.equal(bestStreak({}), 0);
  assert.equal(bestStreak({ '2026-11-01': 10 }), 1);
  const days = { '2026-10-30': 5, '2026-10-31': 5, '2026-11-01': 5, '2026-11-03': 9, '2026-11-04': 0, '2026-11-05': 3 };
  assert.equal(bestStreak(days), 3, 'runs across a month end; zero-XP days break it');
  assert.equal(bestStreak({ '2026-03-28': 1, '2026-03-29': 1, '2026-03-30': 1 }), 3, 'survives a daylight-saving change');
});

test('a month grid starts on Monday and marks XP, today and the future', () => {
  const cells = monthGrid(2026, 11, { '2026-12-01': 40, '2026-12-02': 5 }, new Date(2026, 11, 2, 15));
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0], null, '1 December 2026 is a Tuesday, so one blank cell first');
  assert.equal(cells[1].day, 1);
  assert.equal(cells.filter(Boolean).length, 31);
  const [, tue, wed, thu] = [null, ...cells.filter(Boolean)];
  assert.equal(tue.xp, 40);
  assert.equal(wed.today, true);
  assert.equal(thu.future, true);
});
