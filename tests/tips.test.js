// Language tips: what the coach found, where it is in the message, how much was right, and the
// tint a bubble gets. All pure.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanIssues, cleanFeedback, locateIssues, gradeText, presentFeedback, tipColor, contrastOn, tipStyle, tipLabel, TIP_STOPS, markText, MAX_ISSUES } from '../public/js/tips.js';

const issue = (wrong, fix = 'x', extra = {}) => ({ wrong, fix, why: 'because', kind: 'grammar', ...extra });

test('the coach’s issues are made safe: short plain strings, a known kind, no no-ops, at most four', () => {
  const clean = cleanIssues([
    { wrong: '  je   faut ', fix: 'il faut', why: 'x'.repeat(500), kind: 'grammar' },
    { wrong: 'same', fix: 'same', why: '', kind: 'grammar' }, // changes nothing
    { wrong: '', fix: 'nothing to point at', why: '', kind: 'grammar' },
    { wrong: 'a', fix: 'b', why: '', kind: 'made-up-kind' },
    ...Array.from({ length: 10 }, (_, i) => issue(`w${i}`)),
  ]);
  assert.equal(clean.length, MAX_ISSUES);
  assert.deepEqual(clean[0], { wrong: 'je faut', fix: 'il faut', why: 'x'.repeat(200), kind: 'grammar' });
  assert.equal(clean[1].kind, 'grammar', 'an unknown kind becomes grammar');
  assert.deepEqual(cleanIssues(undefined), []);
  assert.deepEqual(cleanIssues('nope'), []);
  assert.deepEqual(cleanFeedback({ verdict: 'great', issues: [issue('a')] }).issues, [], 'a great message has no issues');
  assert.equal(cleanFeedback({ verdict: 'nonsense' }).verdict, 'ok');
});

test('issues are found in the message, in order, never overlapping, and only if really there', () => {
  const text = 'Je faut aller au magasin. Je faut dormir.';
  const found = locateIssues(text, [issue('Je faut', 'Il faut'), issue('Je faut', 'Il faut'), issue('not in it', 'x')]);
  assert.deepEqual(found.map((f) => [f.start, f.end]), [[0, 7], [26, 33]], 'two occurrences, two issues, the made-up one dropped');
  assert.equal(text.slice(found[1].start, found[1].end), 'Je faut');

  // Capitals and accents don't have to match: the coach may "fix" the spelling of what it quotes.
  const loose = locateIssues('Elle est alle au marche', [issue('allé au marché', 'allée au marché')]);
  assert.deepEqual(loose.map((f) => [f.start, f.end]), [[9, 23]]);
  assert.deepEqual(locateIssues('x', [issue('y')]), []);
  assert.deepEqual(locateIssues('', [issue('y')]), []);

  // A phrase inside another phrase is not found twice.
  const nested = locateIssues('Il a mangé les pommes', [issue('a mangé les pommes', 'x'), issue('mangé', 'y')]);
  assert.equal(nested.length, 1);

  // Positions stay right after an emoji (two UTF-16 units) even when the fallback match is used.
  const emoji = '😀 Elle est alle ici';
  const at = locateIssues(emoji, [issue('ALLÉ', 'allée')]);
  assert.equal(emoji.slice(at[0].start, at[0].end), 'alle');
});

test('percentage correct: the share of words that are not part of a mistake, held down by the verdict', () => {
  assert.deepEqual(gradeText('Salut, ça va ?', { verdict: 'great' }), { pct: 100, issues: [] });

  // One word in five is wrong: 80%. Two in five: 60%.
  assert.equal(gradeText('Je suis allé au magasin', { verdict: 'fix', issues: [issue('allé', 'allée')] }).pct, 80);
  assert.equal(gradeText('Je faut partir ce soir', { verdict: 'fix', issues: [issue('Je faut', 'Il faut')] }).pct, 60);
  assert.equal(gradeText('Je faut partir ce soir', { verdict: 'fix', issues: [issue('Je faut', 'Il faut')] }).issues.length, 1);

  // A long message with one slip would be 97%, but a message that needed fixing never reads above 85%,
  // and one that was merely unnatural never above 95%.
  const long = `${Array(29).fill('mot').join(' ')} faux`;
  assert.equal(gradeText(long, { verdict: 'fix', issues: [issue('faux', 'bon')] }).pct, 85);
  assert.equal(gradeText(long, { verdict: 'ok', issues: [issue('faux', 'bon')] }).pct, 95);
  assert.equal(gradeText('Je vais au marché avec mon frère', { verdict: 'ok', issues: [issue('mon frère', 'mon petit frère')] }).pct, 71, 'five of seven words are fine; below the cap, the words decide');

  // "Understandable" never reads as mostly wrong: three of five words in the slip would be 40%, but it stays at 70%.
  assert.equal(gradeText('Ayy c’est dingue qu’il marche', { verdict: 'ok', issues: [issue('c’est dingue qu’il', 'x')] }).pct, 70);
  assert.equal(gradeText('Ayy c’est dingue qu’il marche', { verdict: 'fix', issues: [issue('c’est dingue qu’il', 'x')] }).pct, 40, 'a message that needed fixing has no floor');

  // A verdict with nothing pinned down: 90 for "ok", 60 for "fix". So do issues that change nothing
  // or that are not in the message.
  assert.equal(gradeText('Je vais bien', { verdict: 'ok' }).pct, 90);
  assert.equal(gradeText('Je vais bien', { verdict: 'fix' }).pct, 60);
  assert.equal(gradeText('Je vais bien', { verdict: 'fix', issues: [issue('not here')] }).pct, 60);
  assert.equal(gradeText('Je vais bien', { verdict: 'fix', issues: [issue('bien', 'bien')] }).pct, 60);

  // Written in English: the whole message is the mistake.
  const english = gradeText('I am going to the shop', { verdict: 'fix', issues: [issue('I am going to the shop', 'Je vais au magasin', { kind: 'english' })] });
  assert.equal(english.pct, 0);
  assert.equal(gradeText('😀', { verdict: 'ok', issues: [issue('😀')] }).pct, 90, 'no words to count: the verdict decides');
});

test('what a viewer is shown: older messages (no issues) still get a percentage', () => {
  const legacy = presentFeedback('Salut ça va', { verdict: 'fix', natural: 'Salut, ça va ?', note: 'Add the question mark.' });
  assert.deepEqual(legacy, { verdict: 'fix', natural: 'Salut, ça va ?', note: 'Add the question mark.', pct: 60, issues: [] });
  assert.equal(presentFeedback('x', null), null);
  assert.equal(presentFeedback('x', undefined), null);
  const full = presentFeedback('Je faut partir', { verdict: 'fix', natural: 'Il faut partir', note: '', issues: [issue('Je faut', 'Il faut')] });
  assert.equal(full.issues[0].start, 0);
  assert.equal(full.pct, 33);
});

test('the bubble colour: one scale for everyone, blue → green → yellow → orange → red as less was right', () => {
  const name = (pct) => tipColor(pct).name;
  assert.deepEqual([100, 98, 97].map(name), ['blue', 'blue', 'blue']);
  assert.deepEqual([91, 88, 86].map(name), ['green', 'green', 'green']);
  assert.deepEqual([78, 75, 72].map(name), ['yellow', 'yellow', 'yellow']);
  assert.deepEqual([62, 58, 55].map(name), ['orange', 'orange', 'orange']);
  assert.deepEqual([40, 20, 0].map(name), ['red', 'red', 'red']);
  assert.deepEqual(TIP_STOPS.map((x) => x[1]).filter((n, i, a) => a.indexOf(n) === i), ['blue', 'green', 'yellow', 'orange', 'red'], 'the five colours, in order');

  // Between bands the colour blends (a 94% is a blue-green), and it only ever moves one way: hue falls steadily.
  assert.ok(tipColor(94).h < tipColor(97).h && tipColor(94).h > tipColor(91).h);
  let last = Infinity;
  for (let pct = 100; pct >= 0; pct--) {
    const c = tipColor(pct);
    assert.ok(c.h <= last, `hue never turns back at ${pct}%`);
    last = c.h;
  }

  // Text stays readable: white on the blue, green and red bands, dark on yellow and orange, and at every
  // percentage whichever reads better is chosen (never worse than 4:1).
  for (const pct of [100, 97, 91, 88, 86, 40, 10, 0]) assert.equal(tipColor(pct).tone, 'light', `${pct}%`);
  for (const pct of [78, 75, 72, 62, 58, 55]) assert.equal(tipColor(pct).tone, 'dark', `${pct}%`);
  for (let pct = 0; pct <= 100; pct++) {
    const c = tipColor(pct);
    assert.ok(contrastOn(c.h, c.s, c.l)[c.tone] >= 4, `${pct}% is readable`);
  }

  assert.equal(tipColor(null), null);
  assert.equal(tipColor(NaN), null);
  assert.equal(tipColor(150).name, 'blue', 'clamped');
  assert.equal(tipColor(-5).name, 'red');
  assert.equal(tipStyle(null), '');
  assert.match(tipStyle(100), /^--tip-a:hsl\(\d+ \d+% \d+%\);--tip-b:hsl\(\d+ \d+% \d+%\)$/);
  assert.notEqual(tipStyle(100), tipStyle(50));
  assert.equal(tipLabel(100), 'Spot on');
  assert.equal(tipLabel(92), 'Nearly there');
  assert.equal(tipLabel(75), 'A few fixes');
  assert.equal(tipLabel(50), 'Worth a rewrite');
  assert.equal(tipLabel(10), 'Needs another go');
});

test('a message cut up around its mistakes', () => {
  const text = 'Je faut aller au marché';
  const issues = locateIssues(text, [issue('Je faut', 'Il faut')]);
  assert.deepEqual(markText(text, issues), [{ text: 'Je faut', issue: 0 }, { text: ' aller au marché' }]);
  assert.deepEqual(markText('Bonjour', []), [{ text: 'Bonjour' }]);
  const two = locateIssues('a b c d', [issue('b'), issue('d')]);
  assert.equal(markText('a b c d', two).map((p) => p.text).join(''), 'a b c d', 'nothing lost');
});
