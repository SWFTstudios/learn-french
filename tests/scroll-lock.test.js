import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldDismiss, lockScroll } from '../public/js/scroll-lock.js';

test('a sheet closes when dragged far enough or flicked down', () => {
  const height = 600;
  assert.equal(shouldDismiss({ dy: 0, ms: 50, height }), false);
  assert.equal(shouldDismiss({ dy: -80, ms: 50, height }), false, 'pulling up never closes it');
  assert.equal(shouldDismiss({ dy: 60, ms: 400, height }), false, 'a slow short drag snaps back');
  assert.equal(shouldDismiss({ dy: 150, ms: 900, height }), true, 'a long drag closes it');
  assert.equal(shouldDismiss({ dy: 50, ms: 60, height }), true, 'a quick flick closes it');
  assert.equal(shouldDismiss({ dy: 10, ms: 5, height }), false, 'a twitch is not a flick');
  assert.equal(shouldDismiss({ dy: 70, ms: 600, height: 200 }), true, 'short sheets need a shorter drag');
});

test('lockScroll is harmless without a page', () => {
  const release = lockScroll();
  assert.doesNotThrow(() => { release(); release(); });
});
