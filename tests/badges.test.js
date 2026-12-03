import test from 'node:test';
import assert from 'node:assert/strict';
import { metrics, tierOf, badgeList, newTiers, markSeen, starsEarned, starsLeft, challengesFor, weekStart, forgetMetrics, BADGES, CHALLENGES, TIERS } from '../public/js/badges.js';
import { COLORWAYS, unlocked, whyNotColorway, buyColorway, activeColorway, colorwayVars } from '../public/js/colorways.js';
import { balance, spent } from '../public/js/rewards.js';
import { mergeState, sanitizeState } from '../public/js/merge.js';

const NOW = new Date('2026-03-11T12:00:00'); // a Wednesday
const key = (n) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);
const daysBack = (n, xp = 40) => Object.fromEntries(Array.from({ length: n }, (_, i) => [key(i), xp]));
const fresh = (s) => (forgetMetrics(), s);

test('every badge has rising goals and a tier name for each', () => {
  for (const b of BADGES) {
    assert.ok(b.goals.length <= TIERS.length, b.id);
    b.goals.forEach((g, i) => i && assert.ok(g > b.goals[i - 1], `${b.id} goals rise`));
  }
});

test('the longest streak counts practised days, bridged by freezes', () => {
  const s = fresh({ days: { [key(5)]: 30, [key(4)]: 30, [key(2)]: 30, [key(1)]: 30, [key(0)]: 30 }, frozen: { [key(3)]: 'fz.aaaa' } });
  const m = metrics(s, NOW);
  assert.equal(m.streak, 5, 'the frozen day keeps the run going without adding to it');
  assert.equal(m.days, 5);
  assert.equal(m.freeze, 1);
  assert.equal(tierOf(s, 'streak', NOW), 0, 'Bronze at 3 days');
});

test('perfect messages, conversations, scenes and comebacks are counted', () => {
  const t = NOW.getTime();
  const msg = (verdict) => ({ role: 'user', text: 'Je pense que oui', at: t, fb: { feedback: { verdict } } });
  const s = fresh({
    days: { [key(30)]: 20, [key(0)]: 20 },
    conversations: [{ id: 'c1', startedAt: t, messages: [msg('great'), msg('ok'), msg('great')] }],
    chats: { cafe: { startedAt: t, messages: [msg('great')] } },
    scenes: { a: { at: t, runs: 3 }, b: { at: t } },
  });
  const m = metrics(s, NOW);
  assert.equal(m.perfect, 3);
  assert.equal(m.chats, 1, 'a chat with fewer than 3 messages is not a conversation yet');
  assert.equal(m.scenes, 4);
  assert.equal(m.comeback, 1);
});

test('every week has one easy, one medium and one hard challenge, the same on every device', () => {
  const monday = weekStart('2026-03-11');
  assert.equal(monday, '2026-03-09');
  const a = challengesFor(monday);
  assert.deepEqual(a.map((c) => c.level), [0, 1, 2]);
  assert.deepEqual(challengesFor(monday).map((c) => c.id), a.map((c) => c.id));
  assert.ok(CHALLENGES.every((c) => c.goal > 0));
});

test('finished challenges and badge tiers earn stars, and stars can be spent', () => {
  const s = fresh({ days: daysBack(60, 120), studyTime: daysBack(60, 30), ledger: {}, settings: {} });
  const m = metrics(s, NOW);
  assert.ok(m.challenges > 0, 'a busy two months finishes challenges');
  const earned = starsEarned(s, NOW);
  assert.ok(earned > 20);
  const aurore = COLORWAYS.find((c) => c.id === 'aurore');
  assert.equal(whyNotColorway(s, aurore, NOW), '');
  assert.ok(buyColorway(s, 'aurore', NOW.getTime()));
  forgetMetrics();
  assert.equal(starsLeft(s, NOW), earned - aurore.unlock.stars);
  assert.ok(unlocked(s, aurore, NOW));
  assert.equal(spent(s), 0, 'a star colorway costs no XP');
});

test('XP colorways cost XP and some only open after enough XP earned', () => {
  const s = fresh({ days: { [key(0)]: 400 }, ledger: {}, settings: {} });
  const lagon = COLORWAYS.find((c) => c.id === 'lagon');
  const terre = COLORWAYS.find((c) => c.id === 'terre');
  assert.match(whyNotColorway(s, terre, NOW), /Opens at 1,500 XP/);
  assert.ok(buyColorway(s, 'lagon', NOW.getTime()));
  assert.equal(balance(s), 400 - lagon.unlock.xp);
  assert.equal(buyColorway(s, 'lagon', NOW.getTime()), false, 'bought once');
  assert.equal(buyColorway(s, 'braise', NOW.getTime()), false, 'earned colorways cannot be bought');
});

test('earned colorways unlock with their badge, and a locked choice falls back to the default', () => {
  const s = fresh({ days: daysBack(7), settings: { colorway: 'braise' } });
  assert.ok(unlocked(s, COLORWAYS.find((c) => c.id === 'cafe'), NOW), '7-day streak');
  assert.equal(activeColorway(s, NOW).id, 'parlons', 'braise needs 30 days');
  forgetMetrics();
  s.days = daysBack(30);
  assert.equal(activeColorway(s, NOW).id, 'braise');
});

test('there are at least 20 colorways, each with a light and a dark base', () => {
  assert.ok(COLORWAYS.length >= 20);
  assert.equal(new Set(COLORWAYS.map((c) => c.id)).size, COLORWAYS.length);
  for (const c of COLORWAYS) {
    assert.equal(c.blobs.length, 4, c.id);
    for (const hex of [...c.blobs, ...c.light, ...c.dark]) assert.match(hex, /^#[0-9a-f]{6}$/, c.id);
    assert.ok(/^[a-z]{2,16}$/.test(c.id), 'ids fit the ledger');
    if (c.unlock.badge) assert.ok(BADGES.find((b) => b.id === c.unlock.badge)?.goals[c.unlock.tier], `${c.id} names a real tier`);
    if (c.id !== 'parlons') assert.notEqual(colorwayVars(c, true)['--bg'], colorwayVars(c, false)['--bg']);
  }
});

test('new tiers are reported once', () => {
  const s = fresh({ days: daysBack(8), badgeSeen: {} });
  const found = newTiers(s, NOW);
  assert.ok(found.some((f) => f.badge.id === 'streak' && f.tier === 1));
  markSeen(s, NOW);
  assert.deepEqual(newTiers(s, NOW), []);
  assert.equal(badgeList(s, NOW).find((b) => b.id === 'streak').tier, 1);
});

test('colorway purchases and seen badges survive syncing', () => {
  const a = sanitizeState({ ledger: { 'cw.aurore': { c: 0, s: 8, t: 5 }, 'cw.BAD': { c: 1 } }, badgeSeen: { streak: 2, xp: 'x', __proto__: 1 } });
  assert.deepEqual(a.ledger, { 'cw.aurore': { c: 0, t: 5, s: 8 } });
  assert.deepEqual(a.badgeSeen, { streak: 2 });
  const merged = mergeState(a, { ledger: {}, badgeSeen: { streak: 1, days: 0 } });
  assert.deepEqual(merged.badgeSeen, { streak: 2, days: 0 });
  assert.ok(merged.ledger['cw.aurore']);
  assert.ok(sanitizeState({ settings: { colorway: 'nuit', lava: false } }).settings.colorway === 'nuit');
});

test('every colorway has a rarity, and the rarest are the hardest to get', async () => {
  const { RARITIES } = await import('../public/js/colorways.js');
  const ids = RARITIES.map((r) => r.id);
  for (const c of COLORWAYS) assert.ok(ids.includes(c.rarity), c.id);
  assert.ok(COLORWAYS.length >= 40);
  for (const c of COLORWAYS.filter((x) => ['legendary', 'mythic'].includes(x.rarity))) assert.ok(!c.unlock.free && !c.unlock.xp, `${c.id} cannot be bought with XP`);
  assert.ok(COLORWAYS.filter((c) => c.rarity === 'mythic').length >= 2);
});

test('every colorway sits in a colour-wheel family, with unique ids that fit the ledger', async () => {
  const { FAMILIES } = await import('../public/js/colorways.js');
  const fams = FAMILIES.map((f) => f.id);
  const ids = new Set();
  for (const c of COLORWAYS) {
    assert.ok(fams.includes(c.family), c.id);
    assert.match(c.id, /^[a-z]{2,16}$/);
    assert.ok(!ids.has(c.id), `duplicate ${c.id}`);
    ids.add(c.id);
    assert.equal(c.blobs.length, 4, c.id);
  }
  assert.ok(COLORWAYS.length >= 55);
  for (const f of fams) assert.ok(COLORWAYS.some((c) => c.family === f), f);
});
