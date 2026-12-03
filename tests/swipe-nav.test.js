import test from 'node:test';
import assert from 'node:assert/strict';
import { tabOf, neighbour, isSwipe } from '../public/js/swipe-nav.js';

test('swiping moves between the four main tabs, and only from them', () => {
  assert.equal(neighbour('#/', 1), '#/library');
  assert.equal(neighbour('#/library/grammar', 1), '#/practice');
  assert.equal(neighbour('#/practice', -1), '#/library');
  assert.equal(neighbour('#/chat', 1), null);
  assert.equal(neighbour('', -1), null);
  assert.equal(neighbour('#/coach', -1), '#/practice');
  assert.equal(tabOf('#/coach/chat/cafe'), -1); // inside a conversation
  assert.equal(tabOf('#/practice/go'), -1); // a running session
  assert.equal(tabOf('#/friends/abc'), -1);
  assert.equal(tabOf('#/settings'), -1);
});

test('only a quick, mostly sideways swipe counts', () => {
  assert.ok(isSwipe(-120, 10, 250));
  assert.ok(!isSwipe(-40, 0, 200)); // too short
  assert.ok(!isSwipe(-120, 90, 250)); // too diagonal
  assert.ok(!isSwipe(-200, 0, 1200)); // a slow drag
});
