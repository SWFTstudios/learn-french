import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, NEWS_ID, shouldShowNews } from '../public/js/whatsnew.js';
import { sanitizeState } from '../public/js/merge.js';

test('the tour shows once, and only to people who already use Parlons', () => {
  const user = { settings: { onboarded: true }, days: { '2026-12-01': 40 } };
  assert.equal(shouldShowNews(user), true);
  assert.equal(shouldShowNews({ ...user, settings: { onboarded: true, seenNews: NEWS_ID } }), false);
  assert.equal(shouldShowNews({ settings: { onboarded: true }, days: {} }), false);
  assert.equal(shouldShowNews({ settings: {}, days: { x: 1 } }), false);
});

test('having seen the tour syncs across devices', () => {
  assert.equal(sanitizeState({ settings: { seenNews: NEWS_ID } }).settings.seenNews, NEWS_ID);
});

test('every step opens a real page and the last one ends the tour', () => {
  const routes = ['#/', '#/colorways', '#/badges', '#/rewards', '#/chat', '#/settings'];
  for (const s of STEPS) {
    assert.ok(routes.includes(s.route), s.route);
    assert.ok(s.title && s.body);
  }
  assert.equal(STEPS.filter((s) => s.last).length, 1);
  assert.ok(STEPS.at(-1).last);
});
