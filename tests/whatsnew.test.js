import test from 'node:test';
import assert from 'node:assert/strict';
import { RELEASES, LATEST, NEWS_ID, shouldShowNews, hasUnreadNews, unseenReleases, tourSteps } from '../public/js/whatsnew.js';
import { sanitizeState } from '../public/js/merge.js';

const user = (settings = {}) => ({ settings: { onboarded: true, ...settings }, days: { '2026-12-01': 40 } });

test('the popup shows once per release, and only to people who already use Parlons', () => {
  assert.equal(shouldShowNews(user()), true);
  assert.equal(shouldShowNews(user({ seenNews: '2026-12-colour' })), true, 'an older release seen still gets the new one');
  assert.equal(shouldShowNews(user({ seenNews: NEWS_ID })), false);
  assert.equal(shouldShowNews({ settings: { onboarded: true }, days: {} }), false);
  assert.equal(shouldShowNews({ settings: {}, days: { x: 1 } }), false);
});

test('Later leaves a banner and a dot until the news is opened or dismissed', () => {
  assert.equal(hasUnreadNews(user()), false, 'the popup comes first');
  assert.equal(hasUnreadNews(user({ seenNews: NEWS_ID })), true);
  assert.equal(hasUnreadNews(user({ seenNews: NEWS_ID, readNews: NEWS_ID })), false);
});

test('unseen releases are the ones newer than the last seen', () => {
  assert.deepEqual(unseenReleases(user({ seenNews: NEWS_ID })), []);
  assert.deepEqual(unseenReleases(user({ seenNews: RELEASES.at(-1).id })).map((r) => r.id), RELEASES.slice(0, -1).map((r) => r.id));
});

test('what has been seen and read syncs across devices', () => {
  const s = sanitizeState({ settings: { seenNews: NEWS_ID, readNews: NEWS_ID } }).settings;
  assert.equal(s.seenNews, NEWS_ID);
  assert.equal(s.readNews, NEWS_ID);
});

test('every release is complete, and its walkthrough opens real pages and ends on where updates live', () => {
  const routes = /^#\/(colorways|badges|rewards|chat|settings|library\/mine|account|coach\/chat\/[a-z-]+)?$/;
  const ids = new Set();
  for (const r of RELEASES) {
    assert.ok(r.id && r.date && r.title && r.items.length && r.steps.length, r.id);
    assert.ok(!ids.has(r.id), `duplicate release id ${r.id}`);
    ids.add(r.id);
    const steps = tourSteps(r);
    assert.ok(steps[0].intro && steps[0].items.length);
    for (const s of steps.slice(1)) {
      const r = typeof s.route === 'function' ? s.route() : s.route;
      assert.match(r, routes);
      assert.ok(s.title && s.body);
    }
    assert.equal(steps.filter((s) => s.last).length, 1);
    assert.ok(steps.at(-1).last && steps.at(-1).spot?.length);
  }
  assert.equal(LATEST, RELEASES[0]);
  assert.match(tourSteps(LATEST, { fresh: true })[0].title, /new things since your last visit/);
});
