// Grading that understands texting French and the language a message is written in:
//   · texting abbreviations and spoken contractions (mnt, bcp, chais pas, t'es, y a…) are never
//     counted as mistakes, unless the coach flags the register (kind "tone");
//   · a message in English (or another language) isn't graded at all: no percentage, no "Spot on",
//     no quality XP; the tip shows how to say it in French instead;
//   · a message that mixes French and English is graded, with the English counted and a cap.

import test from 'node:test';
import assert from 'node:assert/strict';
import { isTextingOnly, looksEnglish, settleFeedback, presentFeedback, gradeText, cleanFeedback, tipLabel, tipColor, isPerfect } from '../public/js/tips.js';
import { tipPanelHtml, bubbleTone, bubbleTint } from '../public/js/views/tip-panel.js';
import { messageXp } from '../public/js/xp.js';
import { call, friends, fakeEnv, fakeClaude, coachAnswer } from './support/social-helpers.js';

const issue = (wrong, fix, kind = 'grammar') => ({ wrong, fix, why: '', kind });

test('a fix that only spells out texting French is not a mistake', () => {
  for (const [w, f] of [
    ['mnt', 'maintenant'],
    ['mtn', 'maintenant'],
    ['bcp', 'beaucoup'],
    ['chais pas', 'je ne sais pas'],
    ["t'es", 'tu es'],
    ['y a', 'il y a'],
    ["c'est pas", "ce n'est pas"],
    ["p'tit", 'petit'],
    ['stp', "s'il te plaît"],
    ['pcq', 'parce que'],
    ['je sais pas', 'je ne sais pas'],
    ['Mnt', 'Maintenant'],
  ])
    assert.equal(isTextingOnly(issue(w, f)), true, `${w} → ${f}`);
});

test('real corrections stay, even around texting French', () => {
  for (const [w, f] of [
    ["t'es", "t'as"], // wrong verb, slang or not
    ["j'ai", 'je'],
    ['a mangé', 'il a mangé'], // a missing subject is a real mistake outside "y a"
    ['Lyon est comment kilomètres de toi', "Lyon est à combien de kilomètres d'ici"],
    ['conduite', 'en voiture'],
    ['Chaque 2 weekends', 'Tous les deux week-ends'],
  ])
    assert.equal(isTextingOnly(issue(w, f)), false, `${w} → ${f}`);
  // In a formal conversation the coach may say slang is the wrong register: that note stays.
  assert.equal(isTextingOnly(issue('slt', 'bonjour', 'tone')), false);
  assert.equal(isTextingOnly(issue('mnt', 'maintenant', 'tone')), false);
});

test('settled feedback drops texting "mistakes"; if they were the only ones, the message is perfect', () => {
  const text = 'Lyon est comment kilomètres de toi et tu habites où mnt ?';
  const fb = settleFeedback(text, {
    verdict: 'fix',
    natural: "Lyon est à combien de kilomètres d'ici, et tu habites où maintenant ?",
    note: '',
    issues: [issue('Lyon est comment kilomètres de toi', "Lyon est à combien de kilomètres d'ici"), issue('mnt', 'maintenant', 'spelling')],
  });
  assert.deepEqual(fb.issues.map((i) => i.wrong), ['Lyon est comment kilomètres de toi'], 'mnt is fine between friends');
  assert.equal(fb.verdict, 'fix');
  assert.ok(presentFeedback(text, fb).pct > 36, 'the score no longer counts "mnt" against them');

  const onlySlang = settleFeedback('chais pas, t’es où mnt ?', { verdict: 'ok', natural: 'Je ne sais pas, tu es où maintenant ?', note: '', issues: [issue('chais pas', 'je ne sais pas'), issue('mnt', 'maintenant')] });
  assert.equal(onlySlang.verdict, 'great');
  assert.deepEqual(onlySlang.issues, []);
  assert.equal(presentFeedback('chais pas, t’es où mnt ?', onlySlang).pct, 100);
});

test('telling English from French', () => {
  assert.equal(looksEnglish('Why wouldn’t they if you’ve been together so long already?'), 'english');
  assert.equal(looksEnglish('I think it is a good idea'), 'english');
  for (const fr of ['Lyon est comment kilomètres de toi et tu habites où mnt?', 'ok cool', 'Je pense que it is a good idea', 'Combien de temps de Lyon à Paris. 2hr conduite sur le weekends?', 'Salut !', 'On se voit ce weekend ?'])
    assert.equal(looksEnglish(fr), null, fr);
});

test('a message in English is not graded: no %, no glow, no "perfect", no quality XP', () => {
  const text = 'Why wouldn’t they if you’ve been together so long already?';
  // What the coach said in the screenshot: "great". The check on the text overrides it.
  const shown = presentFeedback(text, { verdict: 'great', natural: '', note: 'Your English question was clear.' });
  assert.equal(shown.pct, null);
  assert.equal(shown.language, 'english');
  assert.equal(shown.verdict, 'fix');
  assert.equal(tipLabel(shown.pct), 'Not graded');
  assert.equal(tipColor(shown.pct), null);
  assert.equal(isPerfect(shown.pct), false);

  // The coach now says so itself, with the French to try.
  const fb = settleFeedback(text, { language: 'english', verdict: 'great', natural: 'Pourquoi pas, vu que vous êtes ensemble depuis si longtemps ?', note: 'Try it in French!', issues: [issue(text, 'x', 'english')] });
  assert.deepEqual(fb, { verdict: 'fix', natural: 'Pourquoi pas, vu que vous êtes ensemble depuis si longtemps ?', note: 'Try it in French!', issues: [], language: 'english' });
  assert.equal(messageXp({ text, feedback: fb }).reasons.some((r) => /natural|perfect|understandable/.test(r)), false, 'only effort XP');

  // Another language entirely.
  assert.equal(gradeText('¿Dónde está la estación?', { language: 'other', verdict: 'fix' }).pct, null);

  // The tip panel shows the French version instead of a score.
  const m = { id: 'x', kind: 'text', mine: true, text, coach: { feedback: presentFeedback(text, fb), why: [] } };
  const html = tipPanelHtml(m);
  assert.match(html, /Not graded/);
  assert.match(html, /You wrote this in English/);
  assert.match(html, /In French/);
  assert.match(html, /Pourquoi pas/);
  assert.doesNotMatch(html, /% correct|Spot on|bonus XP/);
  assert.equal(bubbleTone(m), '');
  assert.equal(bubbleTint(m), '');
});

test('a message mixing French and English is graded, with the English counted, and never reads as perfect', () => {
  const text = 'Je veux aller au cinema mais I am tired';
  const fb = cleanFeedback({ language: 'mixed', verdict: 'great', issues: [issue('I am tired', 'je suis fatigué', 'english')] });
  assert.equal(fb.verdict, 'ok', 'mixed is "understandable" at best');
  const { pct } = gradeText(text, fb);
  assert.ok(pct < 90 && pct >= 70, `got ${pct}`);
  assert.equal(gradeText('Je veux aller au cinéma ce soir avec mes amis weekend', { language: 'mixed', verdict: 'ok' }).pct, 90, 'capped');
  const html = tipPanelHtml({ id: 'y', kind: 'text', mine: true, text, coach: { feedback: presentFeedback(text, fb), why: [] } });
  assert.match(html, /part English/);
});

test('through the Worker: friends’ coaching drops texting "mistakes" and leaves English ungraded', async () => {
  const run = async (answer, text) => {
    const claude = await fakeClaude(answer);
    try {
      const { env, ada, ben, room } = await friends(fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url }));
      const m = (await call(env, `/api/rooms/${room}/messages`, { body: { text }, cookie: ada })).body.message;
      const res = await call(env, '/api/rooms/coach', { body: { room, message: m.id }, cookie: ada });
      assert.equal(res.status, 200);
      const theirs = (await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ben })).body.messages.find((x) => x.id === m.id);
      return { mine: res.body.message.coach, theirs: theirs.coach };
    } finally {
      claude.close();
    }
  };

  const slang = await run(coachAnswer({ verdict: 'fix', natural: 'Tu es où maintenant ?', issues: [issue('mnt', 'maintenant', 'spelling'), issue("t'es", 'tu es', 'spelling')] }), "t'es où mnt ?");
  assert.equal(slang.mine.feedback.verdict, 'great');
  assert.equal(slang.theirs.feedback.pct, 100);

  const english = await run(coachAnswer({ verdict: 'great', note: 'Clear question.' }), 'Why would they not like you there?');
  assert.equal(english.mine.feedback.pct, null);
  assert.equal(english.theirs.feedback.language, 'english');
  assert.equal(english.mine.why.some((w) => /perfect/.test(w)), false);
});
