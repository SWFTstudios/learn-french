// Lesson plans from your own mistakes: grouping corrections into themes, deciding when to build,
// the plan itself, the AI's polish (checked), and the cards it makes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { themeOf, chatMistakes, friendMistakes, dedupe, shouldBuild, draftPlan, applyAi, applyFix, cleanPlan, cleanPlans, planItems, planProgress, aiBrief, sentenceAround, MAX_PLANS } from '../public/js/lesson-plans.js';
import { buildSession, pickType } from '../public/js/session.js';

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 7, 3, 0);

test('corrections land in the theme a learner would recognise', () => {
  assert.equal(themeOf({ wrong: 'la portable', fix: 'le portable', kind: 'grammar' }), 'gender');
  assert.equal(themeOf({ wrong: 'le personne', fix: 'la personne', kind: 'grammar' }), 'gender');
  assert.equal(themeOf({ wrong: 'une problème', fix: 'un problème', kind: 'grammar' }), 'gender');
  assert.equal(themeOf({ wrong: 'je mangeais', fix: 'j’ai mangé', kind: 'grammar' }), 'grammar', 'a tense change with more words is grammar');
  assert.equal(themeOf({ wrong: 'nous allez', fix: 'nous allons', kind: 'grammar' }), 'verb');
  assert.equal(themeOf({ wrong: 'ils parle', fix: 'ils parlent', kind: 'grammar' }), 'verb');
  assert.equal(themeOf({ wrong: 'elle est fatigué', fix: 'elle est fatiguée', kind: 'grammar' }), 'agree');
  assert.equal(themeOf({ wrong: 'status', fix: 'statut', kind: 'vocabulary' }), 'word');
  assert.equal(themeOf({ wrong: 'tres', fix: 'très', kind: 'spelling' }), 'spelling');
  assert.equal(themeOf({ wrong: 'prendre soin de son image', fix: 'soigner son image', kind: 'vocabulary' }), 'phrase');
  assert.equal(themeOf({ wrong: 'vas y', fix: 'y vas', kind: 'grammar' }), 'order');
  assert.equal(themeOf({ wrong: 'Ce comme ça', fix: 'C’est comme ça', kind: 'grammar' }), 'grammar');
  assert.equal(themeOf({ wrong: 'my phone', fix: 'mon portable', kind: 'english' }), 'english');
  assert.equal(themeOf({ wrong: 'salut', fix: 'bonjour', kind: 'tone' }), 'register');
});

const chatState = {
  chats: {
    cafe: {
      startedAt: NOW - 30 * H,
      messages: [
        { role: 'assistant', text: 'Salut !' },
        { role: 'user', text: 'Ce comme ça, j’ai oublié la portable.', at: NOW - 20 * H, fb: { feedback: { verdict: 'fix', issues: [{ wrong: 'Ce comme ça', fix: 'C’est comme ça', why: 'C’est needs its verb.', kind: 'grammar' }, { wrong: 'la portable', fix: 'le portable', why: 'Portable is masculine.', kind: 'grammar' }] } } },
        { role: 'user', text: 'mnt je suis là', at: NOW - 19 * H, fb: { feedback: { verdict: 'ok', issues: [{ wrong: 'mnt', fix: 'maintenant', why: '', kind: 'spelling' }] } } },
      ],
    },
  },
  conversations: [{ id: 'c1', endedAt: NOW - 40 * H, messages: [{ role: 'user', text: 'Le personne est gentille.', fb: { feedback: { issues: [{ wrong: 'Le personne', fix: 'La personne', why: 'Personne is feminine.', kind: 'grammar' }] } } }] }],
};

const friendRows = [
  { text: 'Mon status a changé', original_text: null, created_at: NOW - 10 * H, coach: JSON.stringify({ feedback: { verdict: 'fix', issues: [{ wrong: 'status', fix: 'statut', why: '“Statut” is the French word.', kind: 'vocabulary' }] } }) },
  { text: 'Il faut soigner son image.', original_text: 'Il faut prendre soin de son image.', created_at: NOW - 9 * H, edited_at: NOW - 8 * H, coach: { feedback: { verdict: 'great', issues: [] }, was: { verdict: 'ok', issues: [{ wrong: 'prendre soin de son image', fix: 'soigner son image', why: 'The set phrase.', kind: 'vocabulary' }] } } },
  { text: 'broken', coach: '{not json', created_at: NOW },
];

test('mistakes are gathered from AI chats and friend messages, texting French left out', () => {
  const chat = chatMistakes(chatState);
  assert.deepEqual(chat.map((m) => [m.wrong, m.theme]), [['Ce comme ça', 'grammar'], ['la portable', 'gender'], ['Le personne', 'gender']]);
  assert.equal(chat[1].text, 'Ce comme ça, j’ai oublié la portable.');
  assert.equal(chat[2].at, NOW - 40 * H, 'an archived chat without times uses when it ended');
  assert.equal(chatMistakes(chatState, NOW - 25 * H).length, 2, 'since');

  const fr = friendMistakes(friendRows);
  assert.deepEqual(fr.map((m) => [m.wrong, m.theme, m.src]), [['status', 'word', 'friend'], ['prendre soin de son image', 'phrase', 'friend']]);
  assert.equal(fr[1].text, 'Il faut prendre soin de son image.', 'the first version of a rewrite is where the mistake was');

  const twice = dedupe([...chat, ...chat]);
  assert.equal(twice.length, 3);
});

test('a long message keeps only the sentence with the mistake', () => {
  const long = `${'Bonjour à tous, je voulais vous raconter ma journée. '.repeat(3)}Hier j’ai perdu la portable au café. Voilà.`;
  assert.equal(sentenceAround(long, 'la portable'), 'Hier j’ai perdu la portable au café.');
});

test('a plan is built only when enough new mistakes piled up, and not too often', () => {
  const ms = [...chatMistakes(chatState), ...friendMistakes(friendRows)];
  assert.equal(shouldBuild([], ms, { now: NOW, mode: 'practice' }), true, '5 new mistakes while practising');
  assert.equal(shouldBuild([], ms.slice(0, 4), { now: NOW, mode: 'practice' }), false);
  assert.equal(shouldBuild([], ms.slice(0, 3), { now: NOW, mode: 'night' }), true, 'overnight, 3 is enough');
  const plan = draftPlan(ms, { now: NOW - 2 * H });
  assert.equal(shouldBuild([plan], ms, { now: NOW, mode: 'night' }), false, 'nothing new since the last plan, and too soon');
  const later = [...ms, ...ms.slice(0, 3).map((m, i) => ({ ...m, text: `${m.text} ${i}`, at: NOW + 20 * H }))];
  assert.equal(shouldBuild([plan], later, { now: NOW + 21 * H, mode: 'night' }), true);
});

test('the draft plan: strongest themes first, your own sentences, fixed', () => {
  const ms = [...chatMistakes(chatState), ...friendMistakes(friendRows)];
  const plan = draftPlan(ms, { now: NOW, by: 'night' });
  assert.equal(plan.id, '202612070300');
  assert.equal(plan.by, 'night');
  assert.equal(plan.from, 5);
  assert.equal(plan.themes[0].key, 'gender', 'two gender slips lead');
  assert.equal(plan.themes.length, 3);
  const g = plan.themes[0];
  assert.deepEqual(g.examples.map((e) => [e.wrong, e.fix, e.right]), [['la portable', 'le portable', 'Ce comme ça, j’ai oublié le portable.'], ['Le personne', 'La personne', 'La personne est gentille.']]);
  assert.match(plan.title, / and /);
  assert.equal(draftPlan(ms, { now: NOW, plans: [plan] }), null, 'nothing new: no plan');
});

test('applyFix keeps capitals and finds the words ignoring accents', () => {
  assert.equal(applyFix('Ce comme ça.', 'Ce comme ça', 'c’est comme ça'), 'C’est comme ça.');
  assert.equal(applyFix('je suis tres content', 'très', 'vraiment'), 'je suis vraiment content');
  assert.equal(applyFix('rien', 'autre', 'chose'), null);
});

test('the AI polish is checked: unknown themes and junk are dropped', () => {
  const plan = draftPlan([...chatMistakes(chatState), ...friendMistakes(friendRows)], { now: NOW });
  const brief = aiBrief(plan, { level: 'B1' });
  assert.equal(brief.themes[0].mistakes[0].wrote, 'la portable');
  assert.ok(!JSON.stringify(brief).includes('gentille') || brief.themes.some((t) => t.mistakes.some((m) => m.sentence.includes('gentille'))), 'only the sentences with mistakes');

  const out = applyAi(plan, {
    title: 'Le or la, and a saying to keep',
    intro: 'Three things that caught you this week.',
    themes: [
      { key: 'gender', name: 'Le or la: nouns that fooled you', rule: 'Portable is masculine; personne is always feminine.', hook: 'Le portable, like le téléphone.', drills: [{ en: 'I lost my phone.', fr: 'J’ai perdu mon portable.' }, { en: '', fr: 'x' }, { en: 'Same', fr: 'Same' }] },
      { key: 'hack', name: 'x', drills: [{ en: 'a', fr: 'b' }] },
    ],
  });
  assert.equal(out.ai, true);
  assert.equal(out.title, 'Le or la, and a saying to keep');
  assert.equal(out.themes[0].name, 'Le or la: nouns that fooled you');
  assert.deepEqual(out.themes[0].drills.map((d) => d.fr), ['J’ai perdu mon portable.']);
  assert.equal(out.themes.length, plan.themes.length, 'no theme added');
  assert.equal(applyAi(plan, { themes: [{ key: 'nope' }] }), plan, 'nothing usable: the draft stays');
  assert.equal(applyAi(plan, null), plan);
});

test('stored plans are cleaned, capped and sorted', () => {
  const plan = draftPlan([...chatMistakes(chatState), ...friendMistakes(friendRows)], { now: NOW });
  assert.deepEqual(cleanPlan(plan), plan);
  assert.equal(cleanPlan({ ...plan, id: '../x' }), null);
  assert.equal(cleanPlan({ ...plan, themes: [{ key: 'evil' }] }), null);
  const many = Array.from({ length: 9 }, (_, i) => ({ ...plan, id: String(202612010000 + i), at: NOW + i }));
  const kept = cleanPlans(many);
  assert.equal(kept.length, MAX_PLANS);
  assert.equal(kept[0].id, '202612010008');
});

test('a plan becomes cards: your sentences as rewrites, fresh ones to say in French', () => {
  let plan = draftPlan([...chatMistakes(chatState), ...friendMistakes(friendRows)], { now: NOW });
  plan = applyAi(plan, { themes: [{ key: 'gender', name: 'Le or la', drills: [{ en: 'I lost my phone.', fr: 'J’ai perdu mon portable.' }] }] });
  const items = planItems(plan);
  const mine = items.filter((i) => i.kind === 'rewrite');
  const fresh = items.filter((i) => i.kind === 'plan');
  assert.ok(mine.length >= 4);
  assert.equal(mine[0].original, 'Ce comme ça, j’ai oublié la portable.');
  assert.equal(mine[0].fr, 'Ce comme ça, j’ai oublié le portable.');
  assert.equal(mine[0].fixes[0].start, 'Ce comme ça, j’ai oublié '.length);
  assert.deepEqual(fresh.map((i) => [i.en, i.fr]), [['I lost my phone.', 'J’ai perdu mon portable.']]);
  assert.ok(items.every((i) => i.id.startsWith(`lp.${plan.id}.`)));
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'ids are unique');

  assert.equal(pickType(fresh[0], null), 'produce');
  const session = buildSession({ cards: {}, track: `plan:${plan.id}`, extra: items });
  assert.equal(session.filter((s) => s.type !== 'intro').length, items.length, 'every card of the plan, no intros');
  assert.ok(session.every((s) => s.type !== 'intro'));

  const p0 = planProgress(plan, {});
  assert.deepEqual([p0.done, p0.finished], [0, false]);
  const cards = Object.fromEntries(items.map((i) => [i.id, { id: i.id, last: NOW }]));
  assert.equal(planProgress(plan, cards).finished, true);
});

// --- Through the Worker: the overnight job, friend-chat mistakes and the polish ---------------------
import { call, friends, fakeEnv, fakeClaude, coachAnswer } from './support/social-helpers.js';
import { buildNightlyPlans } from '../src/lesson-plan.js';
import { pushState } from '../src/sync.js';

const issue = (wrong, fix, kind = 'grammar') => ({ wrong, fix, why: 'Because.', kind });

async function setup(claudeReply) {
  const claude = claudeReply ? await fakeClaude(claudeReply) : null;
  const extra = claude ? { ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url } : {};
  const { env, ada, ben, room } = await friends(fakeEnv(extra));
  const adaId = (await env.DB.prepare("SELECT id FROM users WHERE email = 'ada@example.com'").first()).id;
  return { env, ada, ben, room, adaId, claude };
}

test('overnight: someone away a few hours gets a plan in their progress, built once', async () => {
  const { env, adaId } = await setup();
  const now = Date.now();
  await pushState(env, adaId, { ...chatState, chats: { cafe: { ...chatState.chats.cafe, messages: chatState.chats.cafe.messages.map((m) => (m.at ? { ...m, at: now - 6 * H } : m)) } }, conversations: [{ ...chatState.conversations[0], endedAt: now - 7 * H }] }, now - 5 * H);
  await env.DB.prepare('UPDATE sessions SET last_seen = ?').bind(now - 5 * H).run();
  await env.DB.prepare('UPDATE users SET last_login_at = ?').bind(now - 5 * H).run();
  const before = await env.DB.prepare('SELECT last_sync_at FROM profiles WHERE user_id = ?').bind(adaId).first();

  const r = await buildNightlyPlans(env, now);
  assert.deepEqual(r, { built: 1 });
  const doc = JSON.parse(await (await env.PROGRESS.get(`users/${adaId}/state.json`)).text());
  assert.equal(doc.state.lessonPlans.length, 1);
  const plan = doc.state.lessonPlans[0];
  assert.equal(plan.by, 'night');
  assert.equal(plan.ai, false, 'no AI key: the plan is built from the corrections alone');
  assert.equal(plan.themes[0].key, 'gender');
  const after = await env.DB.prepare('SELECT last_sync_at FROM profiles WHERE user_id = ?').bind(adaId).first();
  assert.equal(after.last_sync_at, before.last_sync_at, 'the job doesn’t count as using the app');

  assert.deepEqual(await buildNightlyPlans(env, now + H), { unchanged: 1 }, 'nothing changed since: not even read again');
  assert.deepEqual(await buildNightlyPlans(env, now + 40 * H), {}, 'away too long: left alone');
});

test('overnight: someone still in the app, or with too little new, gets nothing', async () => {
  const { env, adaId } = await setup();
  const now = NOW + 30 * 24 * H; // a month after those chats
  await pushState(env, adaId, chatState, now);
  await env.DB.prepare('UPDATE sessions SET last_seen = ?').bind(now - 60_000).run();
  assert.deepEqual(await buildNightlyPlans(env, now), {}, 'active a moment ago');
  await env.DB.prepare('UPDATE sessions SET last_seen = ?').bind(now - 5 * H).run();
  await env.DB.prepare('UPDATE users SET last_login_at = ?').bind(now - 5 * H).run();
  assert.deepEqual(await buildNightlyPlans(env, now), { 'not-enough': 1 }, 'those mistakes are weeks old');
  assert.deepEqual(await buildNightlyPlans({ ...env, LESSON_PLANS_PER_RUN: '0' }, now), { off: true });
});

test('friend-chat corrections are yours alone, and the overnight polish uses Haiku', async () => {
  const { env, ada, ben, room, adaId, claude } = await setup((req) => {
    if (/lesson plan/.test(req.system?.[0]?.text || req.system || '')) {
      return { title: 'Le or la, and your verbs', intro: 'Two things from this week.', themes: [{ key: 'gender', name: 'Le or la?', rule: 'Portable is masculine.', hook: 'Le portable, le téléphone.', drills: [{ en: 'My phone is new.', fr: 'Mon portable est neuf.', note: 'masculine' }] }] };
    }
    return coachAnswer({ verdict: 'fix', issues: [issue('la portable', 'le portable'), issue('nous allez', 'nous allons')] });
  });
  try {
    const now = Date.now();
    for (const text of ['J’ai la portable, nous allez au parc.', 'Encore la portable, nous allez où ?']) {
      const m = (await call(env, `/api/rooms/${room}/messages`, { body: { text }, cookie: ada })).body.message;
      assert.equal((await call(env, '/api/rooms/coach', { body: { room, message: m.id }, cookie: ada })).status, 200);
    }
    const mine = (await call(env, '/api/lessons/mistakes', { method: 'GET', cookie: ada })).body.mistakes;
    assert.equal(mine.length, 4);
    assert.deepEqual([...new Set(mine.map((m) => m.theme))].sort(), ['gender', 'verb']);
    assert.deepEqual((await call(env, '/api/lessons/mistakes', { method: 'GET', cookie: ben })).body.mistakes, [], 'Ben never sees Ada’s');
    assert.equal((await call(env, '/api/lessons/mistakes', { method: 'GET' })).status, 401);

    await pushState(env, adaId, { settings: { level: 'B1' } }, now - 5 * H);
    await env.DB.prepare('UPDATE sessions SET last_seen = ?').bind(now - 5 * H).run();
    await env.DB.prepare('UPDATE users SET last_login_at = ?, email_verified = 1').bind(now - 5 * H).run();
    assert.deepEqual(await buildNightlyPlans(env, now), { ai: 1 });
    const plan = JSON.parse(await (await env.PROGRESS.get(`users/${adaId}/state.json`)).text()).state.lessonPlans[0];
    assert.equal(plan.title, 'Le or la, and your verbs');
    assert.deepEqual(plan.themes.map((t) => t.key), ['gender', 'verb']);
    assert.equal(plan.themes[0].drills[0].fr, 'Mon portable est neuf.');
    const last = claude.calls[claude.calls.length - 1];
    assert.equal(last.model, 'claude-haiku-5-5');
    assert.ok(!JSON.stringify(last.messages).includes('ada@example.com'), 'only the corrections are sent');
    const usage = await env.DB.prepare("SELECT COUNT(*) AS n FROM usage_events WHERE route = '/cron/lesson-plan' AND user_id = ?").bind(adaId).first();
    assert.equal(usage.n, 1, 'the polish is billed to the learner like any AI call');

    // The app's own polish request goes through the same AI gate.
    const draft = draftPlan(chatMistakes(chatState), { now });
    const polished = await call(env, '/api/lessons/polish', { body: { plan: draft, level: 'B1' }, cookie: ada });
    assert.equal(polished.status, 200);
    assert.equal(polished.body.plan.ai, true);
    assert.equal((await call(env, '/api/lessons/polish', { body: { plan: { id: 'x' } }, cookie: ada })).status, 400);
    assert.equal((await call(env, '/api/lessons/polish', { body: { plan: draft } })).status, 401);
  } finally {
    claude.close();
  }
});
