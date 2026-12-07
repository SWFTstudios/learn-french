// The Sprint: one continuous, ~7-minute loop built for fast progress.
//   01 Warm-up  a few due reviews (retrieval keeps yesterday's phrases alive)
//   02 Scene    an intention in a real situation: say it first, compare with the
//               natural French and the near-alternatives that change the meaning,
//               act out the scene, then reuse the pattern with new verbs
//   03 Ear      hear a line from a dialogue (no text) and catch the move
//   04 Use it   jump straight into a chat with the scene's pattern as a challenge

import { SCENES, SCENE_BY_ID } from '../data/scenes.js';
import { DIALOGUES, parseLine, plainText } from '../data/dialogues.js';
import { FN_BY_ID, PATTERNS } from '../data/functions.js';
import { SCENARIO_BY_ID } from '../data/scenarios.js';
import { buildSession, shuffle } from '../session.js';
import { state, save } from '../store.js';
import { newCard, DAY } from '../srs.js';
import { checkTyped, similarity, normalize, reordered } from '../answer.js';
import { speak, stop } from '../speech.js';
import { enter, pop } from '../anim.js';
import { esc, fr, icon, playBtn, hueStyle, plural } from '../ui.js';
import { playerHtml, mountPlayer, attemptHtml, choices, gradeBar } from './practice.js';
import { pickScene } from '../scene-rules.js';
import { customScenes, maybeGenerateScene } from '../custom-scenes.js';
import { rewriteItems } from '../rewrite-store.js';
import { allPlanItems } from '../lesson-plan-store.js';

const KIND = { best: 'Natural', also: 'Also works', shift: 'Changes the meaning' };

// Level-aware, with "Made for you" scenes taking every other turn (see scene-rules.js).
export function nextScene(st = state) {
  return pickScene(st, SCENES, customScenes(st));
}

export const sceneById = (id, st = state) => SCENE_BY_ID.get(id) || customScenes(st).find((s) => s.id === id) || null;

function earSteps(n, rand = Math.random) {
  const spans = DIALOGUES.flatMap((d) =>
    d.lines.flatMap(([, line, en], li) =>
      parseLine(line)
        .filter((s) => s.fn && s.fn !== 'spoken' && s.text.split(' ').length <= 6)
        .map((s) => ({ ...s, line: plainText(line), raw: line, en, d, li })),
    ),
  );
  return shuffle(spans, rand)
    .slice(0, n)
    .map((target) => {
      const others = shuffle(
        spans.filter((s) => s.text.toLowerCase() !== target.text.toLowerCase()),
        rand,
      );
      const opts = [target.text];
      for (const o of others) if (opts.length < 4 && !opts.some((x) => x.toLowerCase() === o.text.toLowerCase())) opts.push(o.text);
      return { id: `ear:${target.d.id}:${target.li}`, type: 'ear', target, options: shuffle(opts, rand) };
    });
}

export function buildSprint({ sceneId, rand = Math.random } = {}) {
  const scene = sceneById(sceneId) || nextScene();
  const ctx = { scene, attempt: '' };
  // Due rewrite and lesson-plan cards (your own sentences, from chat) can come up in the warm-up too.
  const warm = buildSession({ cards: state.cards, extra: [...rewriteItems(), ...allPlanItems()], maxNew: 0, maxDue: 4, rand });
  const steps = [];
  if (warm.length) steps.push({ type: 'chapter', n: '01', title: 'Warm-up', sub: `${plural(warm.filter((s) => s.type !== 'intro').length, 'quick review')} from earlier` }, ...warm);
  steps.push(
    { type: 'chapter', n: warm.length ? '02' : '01', title: scene.custom ? 'Made for you' : 'The scene', sub: scene.en },
    { type: 'scene-say', ctx },
    { type: 'scene-reveal', ctx },
    { type: 'scene-contrast', ctx },
    { type: 'scene-dialogue', ctx },
    ...scene.transfer.map((t, k) => ({ type: 'scene-transfer', ctx, t, k })),
    { type: 'chapter', n: warm.length ? '03' : '02', title: 'Train your ear', sub: 'Hear it, catch the move. No text.' },
    ...earSteps(3, rand),
  );
  return { steps, scene, ctx };
}

export function renderSprint(query) {
  const { steps, scene } = buildSprint({ sceneId: query.get('scene') });
  const bind = (root) => {
    mountPlayer(root, steps, {
      exit: '#/',
      renderers: RENDERERS,
      onFinish: (stats) => finishScene(scene, stats),
      finishBar: `<a class="btn" href="#/">Done</a><a class="btn go" href="#/coach/chat/cousin">${icon('coach')}Use it with Joey</a>`,
      finishHtml: (stats) => {
        const best = scene.options.find((o) => o.kind === 'best');
        return `<div class="center done sprint-done">
          <p class="eyebrow">Sprint complete · +${stats.xp} xp</p>
          <h2 class="display">Bien joué.</h2>
          <div class="caption big">${fr(best.fr)}</div>
          <p class="muted">${stats.right} of ${stats.total} right. These patterns will come back in your reviews tomorrow.</p>
          <p class="lede center-text">Now the step that makes it yours: use it in a real conversation while it's fresh.</p>
        </div>`;
      },
    });
  };
  return { html: playerHtml('Sprint'), bind };
}

function finishScene(scene, stats) {
  const now = Date.now();
  state.scenes ||= {};
  state.scenes[scene.id] = { at: now, score: stats.total ? stats.right / stats.total : 1, runs: (state.scenes[scene.id]?.runs || 0) + 1 };
  // The scene's patterns join spaced repetition, first due tomorrow.
  for (const id of scene.patterns) if (!state.cards[id] && PATTERNS.some((p) => p.id === id)) state.cards[id] = { ...newCard(id, now), due: now + DAY };
  // Carry the scene into the next chat as an accepted challenge.
  const partner = SCENARIO_BY_ID.get('cousin');
  const best = scene.options.find((o) => o.kind === 'best');
  if (partner) {
    const chat = state.chats.cousin?.messages?.length ? state.chats.cousin : { messages: [{ role: 'assistant', text: partner.opener.fr, en: partner.opener.en }], done: false };
    chat.challenge = { id: scene.patterns[0], title: `Use it: ${best.fr}`, task: scene.situation, example: scene.transfer[0].fr, why: best.why, accepted: true };
    state.chats.cousin = chat;
  }
  save();
  // A good moment to prepare the next personal scene, quietly in the background.
  maybeGenerateScene('sprint');
}

// --- Step renderers ---------------------------------------------------------------------

const RENDERERS = {
  chapter(step, ctx) {
    ctx.stage.innerHTML = `<div class="chapter">
      <span class="chapter-n mono">${step.n}</span>
      <h2 class="display">${esc(step.title)}</h2>
      <p class="muted">${esc(step.sub)}</p>
    </div>`;
    ctx.continueBtn('Go');
    // Chapter cards move on by themselves: the flow shouldn't stop for a title.
    const at = ctx.index;
    setTimeout(() => ctx.index === at && document.body.contains(ctx.stage) && ctx.next(), 1600);
  },

  'scene-say'(step, ctx) {
    const s = step.ctx.scene;
    ctx.stage.innerHTML = `
      <div class="scene-head"><span class="eyebrow">${esc(s.place)}</span>${s.custom ? `<span class="pill made-pill">${icon('sparkle')}Made for you</span>` : ''}</div>
      ${s.custom && s.reason ? `<p class="made-why">${esc(s.reason)}</p>` : ''}
      <p class="situation">${esc(s.situation)}</p>
      <div class="intent-card">
        <span class="mono muted">You want to say</span>
        <div class="intent-en">“${esc(s.say.en)}”</div>
      </div>
      ${attemptHtml({ placeholder: 'Say it out loud, or type it…' })}
      <p class="hint">Try before you look. Even a wrong guess makes the answer stick better.</p>`;
    ctx.bar.innerHTML = `<button class="btn" data-k="skip">Show me</button><button class="btn primary" data-k="go">Compare${icon('next')}</button>`;
    const input = ctx.stage.querySelector('#typed');
    const go = () => {
      step.ctx.attempt = input.value.trim();
      ctx.next();
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), go()));
    input.addEventListener('attempt', go);
    ctx.bar.querySelector('[data-k="go"]').addEventListener('click', go);
    ctx.bar.querySelector('[data-k="skip"]').addEventListener('click', () => {
      step.ctx.attempt = '';
      ctx.next();
    });
  },

  'scene-reveal'(step, ctx) {
    const s = step.ctx.scene;
    const a = step.ctx.attempt;
    const best = s.options.find((o) => o.kind === 'best');
    let verdict = '';
    if (a) {
      const ranked = s.options.map((o) => ({ o, sim: similarity(a, o.fr) })).sort((x, y) => y.sim - x.sim);
      const top = ranked[0];
      const pct = Math.round(top.sim * 100);
      const good = top.sim >= 0.82 && top.o.kind !== 'shift';
      ctx.score(good);
      if (good) ctx.xp(3);
      verdict = `<div class="you-said ${good ? 'good' : top.o.kind === 'shift' && top.sim >= 0.7 ? 'shift' : 'try'}">
        <span class="mono">You said · ${pct}% match</span>
        <div class="you-fr">${fr(a)}</div>
        <p>${good ? (top.o.kind === 'best' ? 'That\'s exactly how a French speaker would put it.' : `Valid: ${esc(top.o.why)}`) : top.o.kind === 'shift' && top.sim >= 0.7 ? `Careful: that means “${esc(top.o.en)}”. ${esc(top.o.why)}` : 'Close enough to learn from. Compare with the natural version below.'}</p>
      </div>`;
    }
    ctx.stage.innerHTML = `
      ${verdict}
      <div class="caption big" data-say="${esc(best.fr)}" role="button" tabindex="0">${fr(best.fr)}</div>
      <p class="caption-en">${esc(best.en)}</p>
      <ul class="options-list">
        ${s.options
          .map(
            (o) => `<li class="opt-row ${o.kind}">
          <span class="opt-kind mono">${KIND[o.kind]}</span>
          <div class="opt-fr">${fr(o.fr)} ${playBtn(o.fr)}</div>
          <div class="opt-en">${esc(o.en)}</div>
          <p class="opt-why">${esc(o.why)}</p>
        </li>`,
          )
          .join('')}
      </ul>`;
    speak(best.fr);
    ctx.continueBtn('Next: spot the difference');
  },

  'scene-contrast'(step, ctx) {
    const s = step.ctx.scene;
    ctx.stage.innerHTML = `<div class="q-head"><span class="q-type mono">Meaning check</span></div>
      <div class="q-card"><p class="q-ask">Same words, different meaning.</p><div class="q-en big">${esc(s.contrast.q)}</div></div>`;
    choices(ctx, {
      options: shuffle(s.options.map((o) => o.fr)),
      answer: s.contrast.answer,
      onAnswer: (ok) => {
        ctx.score(ok);
        if (ok) ctx.xp(2);
        const o = s.options.find((x) => x.fr === s.contrast.answer);
        ctx.feedback(ok, { fr: o.fr, en: o.en, extra: `<p>${esc(o.why)}</p>` });
      },
    });
  },

  'scene-dialogue'(step, ctx) {
    const s = step.ctx.scene;
    const lines = s.dialogue;
    ctx.stage.innerHTML = `<div class="q-head"><span class="q-type mono">Act it out</span><span class="chip sm">You are ${s.you === 'A' ? 'first' : 'second'}</span></div>
      <p class="muted">Press play. When it's your turn, say your line out loud before it's revealed.</p>
      <div class="convo scene-convo">
        ${lines
          .map(
            ([who, f, en], k) => `<div class="msg ${who === s.you ? 'b mine' : 'a'}" data-k="${k}">
          <div class="bubble"><div class="fr-line">${who === s.you ? `<span class="masked">${esc(en)}</span><span class="real" hidden>${fr(f)}</span>` : fr(f)}</div>${who === s.you ? '' : `<div class="en-line">${esc(en)}</div>`}<div class="countdown"><div></div></div></div>
        </div>`,
          )
          .join('')}
      </div>`;
    ctx.bar.innerHTML = `<button class="btn primary wide" data-k="play">${icon('play')}Play the scene</button>`;
    const btn = ctx.bar.querySelector('[data-k="play"]');
    let running = false;
    btn.addEventListener('click', async () => {
      if (running) return;
      running = true;
      btn.disabled = true;
      for (let k = 0; k < lines.length; k++) {
        if (!document.body.contains(ctx.stage)) return;
        const [who, f] = lines[k];
        const row = ctx.stage.querySelector(`.msg[data-k="${k}"]`);
        row.classList.add('current');
        if (who === s.you) {
          row.classList.add('your-turn');
          const bar = row.querySelector('.countdown div');
          const ms = Math.max(2500, f.split(' ').length * 600);
          bar.style.transition = 'none';
          bar.style.width = '100%';
          requestAnimationFrame(() => requestAnimationFrame(() => ((bar.style.transition = `width ${ms}ms linear`), (bar.style.width = '0%'))));
          await new Promise((r) => setTimeout(r, ms));
          row.classList.remove('your-turn');
          row.querySelector('.masked').hidden = true;
          row.querySelector('.real').hidden = false;
          pop(row.querySelector('.bubble'));
          await speak(f);
        } else {
          await speak(f, { alt: true });
        }
        row.classList.remove('current');
      }
      ctx.xp(3);
      ctx.continueBtn('Next: make it your own');
    });
  },

  'scene-transfer'(step, ctx) {
    const t = step.t;
    ctx.stage.innerHTML = `<div class="q-head"><span class="q-type mono">Reuse the pattern · ${step.k + 1}/${step.ctx.scene.transfer.length}</span></div>
      <div class="q-card"><p class="q-ask">Same pattern, new situation:</p><div class="q-en big">“${esc(t.en)}”</div>${attemptHtml({ placeholder: 'Say it, or type it…' })}</div>`;
    ctx.bar.innerHTML = `<button class="btn" data-k="show">Show me</button><button class="btn primary" data-k="check">Check</button>`;
    const input = ctx.stage.querySelector('#typed');
    input.focus({ preventScroll: true });
    const accepted = [t.fr, ...(t.accept || [])];
    const check = (giveUp) => {
      const v = input.value.trim();
      if (!v || giveUp) {
        // Nothing typed: they said it aloud (or gave up). Reveal, then they judge.
        ctx.stage.querySelector('.q-card').insertAdjacentHTML('beforeend', `<div class="reveal"><div class="q-fr">${fr(t.fr)} ${playBtn(t.fr)}</div></div>`);
        speak(t.fr);
        gradeBar(ctx, (g) => {
          ctx.score(g > 0);
          if (g > 0) ctx.xp(2);
          ctx.next();
        }, ['Missed it', 'Close', 'Got it', 'Easy']);
        return;
      }
      let res = checkTyped(v, accepted);
      if (res === 'wrong' && accepted.some((x) => similarity(v, x) >= 0.8 && !reordered(normalize(v), normalize(x)))) res = 'typo';
      input.disabled = true;
      input.classList.add(res === 'wrong' ? 'bad' : 'good');
      ctx.score(res !== 'wrong');
      if (res !== 'wrong') ctx.xp(2);
      ctx.feedback(res === 'correct' ? true : res === 'typo' ? 'typo' : false, { fr: t.fr, en: t.en, attempt: v, accepted });
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !input.disabled && (e.preventDefault(), check()));
    input.addEventListener('attempt', () => check());
    ctx.bar.querySelector('[data-k="check"]').addEventListener('click', () => check());
    ctx.bar.querySelector('[data-k="show"]').addEventListener('click', () => check(true));
  },

  ear(step, ctx) {
    const { target } = step;
    const f = FN_BY_ID.get(target.fn);
    ctx.stage.innerHTML = `<div class="q-head"><span class="q-type mono">Listen · no text</span></div>
      <div class="q-card ear">
        <button class="ear-btn" data-k="play" aria-label="Play the line">${icon('play')}<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></button>
        <p class="q-ask">Which phrase did you hear?</p>
        <button class="btn sm" data-k="slow">Slower</button>
      </div>`;
    const playBtnEl = ctx.stage.querySelector('[data-k="play"]');
    const play = async (rate) => {
      playBtnEl.classList.add('playing');
      await speak(target.line, { rate });
      playBtnEl.classList.remove('playing');
    };
    playBtnEl.addEventListener('click', () => play());
    ctx.stage.querySelector('[data-k="slow"]').addEventListener('click', () => play(0.7));
    setTimeout(() => document.body.contains(playBtnEl) && play(), 350);
    choices(ctx, {
      options: step.options,
      answer: target.text,
      onAnswer: (ok) => {
        ctx.score(ok);
        if (ok) ctx.xp(2);
        stop();
        const lit = parseLine(target.raw)
          .map((s) => (s.text === target.text && s.fn === target.fn ? `<mark class="mv" style="${hueStyle(f.hue)}">${fr(s.text)}</mark>` : fr(s.text)))
          .join('');
        ctx.stage.querySelector('.q-card').insertAdjacentHTML('beforeend', `<div class="reveal"><div class="fr-line big">${lit}</div><p class="muted">${esc(target.en)}</p></div>`);
        ctx.feedback(ok, { extra: `<p><span class="chip fn sm" style="${hueStyle(f.hue)}">${esc(f.name)}</span> ${esc(f.what)}</p>`, say: false });
      },
    });
  },
};
