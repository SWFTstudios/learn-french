import test from 'node:test';
import assert from 'node:assert/strict';
import { filterConversations, filterCounts, dayLabel, withDayDividers, timeLabel } from '../public/js/chat-ui.js';

const rows = [
  { kind: 'friend', name: 'Zoé N’Diaye', username: 'zoe', unread: 2, lastText: 'On se voit demain ?' },
  { kind: 'friend', name: 'Ben', unread: 0, lastText: 'Salut' },
  { kind: 'group', name: 'Les voisins', unread: 5, members: ['Ada', 'Ben'] },
];

test('the inbox filters by tab and by search, ignoring accents and case', () => {
  assert.equal(filterConversations(rows, { f: 'unread' }).length, 2);
  assert.deepEqual(filterConversations(rows, { f: 'friends' }).map((c) => c.name), ['Zoé N’Diaye', 'Ben']);
  assert.deepEqual(filterConversations(rows, { f: 'groups' }).map((c) => c.name), ['Les voisins']);
  assert.deepEqual(filterConversations(rows, { q: 'zoe' }).map((c) => c.name), ['Zoé N’Diaye']);
  assert.deepEqual(filterConversations(rows, { q: 'DEMAIN' }).map((c) => c.name), ['Zoé N’Diaye'], 'searches the last message');
  assert.deepEqual(filterConversations(rows, { q: 'ada' }).map((c) => c.name), ['Les voisins'], 'and group members');
  assert.deepEqual(filterConversations(rows, { q: 'ben', f: 'groups' }).map((c) => c.name), ['Les voisins']);
  assert.deepEqual(filterCounts(rows), { all: 3, unread: 2, friends: 2, groups: 1 });
});

test('days are labelled the way people say them', () => {
  const now = new Date(2026, 2, 10, 15, 0).getTime();
  const at = (d, h = 9) => new Date(2026, 2, d, h, 5).getTime();
  assert.equal(dayLabel(at(10), now), 'Today');
  assert.equal(dayLabel(at(9, 23), now), 'Yesterday');
  assert.equal(dayLabel(at(7), now), 'Saturday');
  assert.equal(dayLabel(at(1), now), 'Mar 1');
  assert.equal(dayLabel(new Date(2025, 11, 31).getTime(), now), 'Dec 31, 2025');
  assert.equal(timeLabel(at(10, 9)), '09:05');
});

test('a time header appears where the day changes or after an hour of quiet', () => {
  const now = new Date(2026, 2, 10, 15).getTime();
  const m = (d, h, min, id) => ({ id, at: new Date(2026, 2, d, h, min).getTime() });
  const html = withDayDividers([m(9, 8, 0, 'a'), m(9, 8, 40, 'b'), m(9, 10, 0, 'c'), m(10, 8, 5, 'd')], (x) => `[${x.id}]`, now);
  assert.equal(
    html,
    '<p class="day-sep"><span><b>Yesterday</b> 08:00</span></p>[a][b]<p class="day-sep"><span><b>Yesterday</b> 10:00</span></p>[c]<p class="day-sep"><span><b>Today</b> 08:05</span></p>[d]',
  );
});
