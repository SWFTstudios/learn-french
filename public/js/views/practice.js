// Practice: spaced-repetition reviews and new items, played in a full-screen
// player. The player is shared with the Sprint, which adds its own step types.

import { priorityIds, statusOf } from '../adaptive.js';
import { TRACKS, itemLabel, notebookItem } from '../content.js';
import { FN_BY_ID } from '../data/functions.js';
import { FRAME_BY_ID, SLOTS } from '../data/frames.js';
import { similarity } from '../answer.js';
import { buildSession, makeQuestion, TYPE_LABEL } from '../session.js';
import { state, grade, addXp, dueCount, lastDays, today } from '../store.js';
import { recordVocab } from '../vocab.js';
import { noteMiss } from '../knowledge.js';
import { checkTyped } from '../answer.js';
import { speak, stop, canListen, listen } from '../speech.js';
import { checkForm, TENSES, PERSONS } from '../conjugate.js';
import { enter, pop, shake, swapIn } from '../anim.js';
import { hydratePhotos } from '../photos.js';
import { isDue } from '../srs.js';
import { esc, fr, on, icon, fnChip, regBadge, playBtn, hueStyle, plural } from '../ui.js';

export function renderPractice() {
  const due = dueCount();
  const groups = [...new Set(TRACKS.map((t) => t.group))];
  const priorities = priorityIds(state);
  const nb = state.notebook.length;
  const nbNew = state.notebook.filter((n) => !state.cards[n.id]).length;
  const week = lastDays(7);
  const practised = week.filter((d) => d.xp > 0).length;
  const mins = Math.max(1, Math.round(due * 0.25));
  const html = `
  <header class="page-head">
    <h1>Practice</h1>
    <p class="lede">A few minutes keeps it in your head.</p>
  </header>
  <a href="#/practice/go" class="hero hero-practice review-hero">
    <div class="hero-row">
      <span class="count-orb" aria-hidden="true">${due}</span>
      <div class="hero-text">
        <span class="hero-title sm">${due ? 'Ready to review' : 'All caught up'}</span>
        <span class="hero-sub">${due ? `About ${plural(mins, 'minute')} · they come back just before you'd forget` : 'Nothing is due. Learn something new below.'}</span>
      </div>
    </div>
    <span class="btn light big wide">${due ? `Start review · ${plural(due, 'card')}` : 'Open reviews'}</span>
  </a>
  ${priorities.length ? `<a class="row-card glow-violet" href="#/practice/go?track=adaptive"><span><strong>From your chats</strong><span>${plural(priorities.length, 'pattern')} you met or stumbled on with the coach</span></span>${icon('next', 'chev')}</a>` : ''}
  <div class="glass week-dots" role="img" aria-label="Practised ${practised} of the last 7 days">
    <span class="muted">This week</span>
    <span class="dots-row">${week.map((d) => `<i class="${d.xp > 0 ? 'on' : ''}${d.date === today() ? ' now' : ''}" title="${esc(d.label)}: ${d.xp} XP"></i>`).join('')}</span>
  </div>
  ${groups
    .map(
      (g) => `<h2 class="section-title">${esc(g)}</h2>
    <div class="list">${TRACKS.filter((t) => t.group === g && !t.hidden)
      .map((t) => {
        const learned = t.ids.filter((id) => state.cards[id]?.reps > 0).length;
        const met = t.ids.filter((id) => state.skillEvidence?.[id]?.seen || state.skillEvidence?.[id]?.independent || state.skillEvidence?.[id]?.help).length;
        const left = t.ids.filter((id) => !state.cards[id]).length;
        return `<a class="list-row track" href="#/practice/go?track=${t.id}" style="${hueStyle(t.hue)}">
          <span class="fn-dot"></span>
          <div><strong>${esc(t.name)}</strong><span>${learned} / ${t.ids.length} reviewed${met ? ` · ${met} met in chat` : ''}</span><div class="meter"><div style="width:${(learned / t.ids.length) * 100}%"></div></div></div>
          <span class="pill">${left ? `Learn ${Math.min(t.maxNew || 5, left)}` : 'Review'}</span>
        </a>`;
      })
      .join('')}</div>`,
    )
    .join('')}
  ${photoRow()}
  <h2 class="section-title">My notebook</h2>
  <div class="list">${nb ? `<a class="list-row track" href="#/practice/go?track=notebook"><span class="fn-dot"></span><div><strong>Phrases I collected</strong><span>${plural(nb, 'phrase')}, ${nbNew} new</span></div><span class="pill">${nbNew ? `Learn ${Math.min(5, nbNew)}` : 'Review'}</span></a>` : '<p class="empty">Save phrases from dialogues and the coach to practise them here.</p>'}</div>`;
  return { html };
}

function photoRow() {
  const items = state.notebook.filter((n) => n.photo);
  if (!items.length) return '';
  const due = items.filter((n) => state.cards[n.id] && isDue(state.cards[n.id])).length;
  const fresh = items.filter((n) => !state.cards[n.id]).length;
  return `<h2 class="section-title">Photo cards</h2>
  <div class="list"><a class="list-row track" href="#/practice/go?track=photos"><span class="fn-dot"></span><div><strong>Name what you see</strong><span>${plural(items.length, 'photo card')}${due ? `, ${due} due` : ''}${fresh ? `, ${fresh} new` : ''} · works offline</span></div><span class="pill">${due || fresh ? 'Practise' : 'Review'}</span></a></div>`;
}

export function renderSession(query) {
  const track = query.get('track');
  let extra = state.notebook.map(notebookItem);
  let cards = state.cards;
  let maxNew;
  if (track === 'photos') {
    // Just the photo cards: their reviews that are due, and a few new ones.
    extra = extra.filter((e) => e.photo);
    const ids = new Set(extra.map((e) => e.id));
    cards = Object.fromEntries(Object.entries(state.cards).filter(([id]) => ids.has(id)));
    maxNew = 8;
  }
  const steps = buildSession({ cards, track, extra, maxNew, priorities: track === 'photos' ? [] : priorityIds(state) });
  return {
    html: playerHtml(),
    bind: (root) =>
      mountPlayer(root, steps, {
        exit: '#/practice',
        empty: `<div class="center"><h2>Nothing to practise right now</h2><p class="muted">No reviews are due${track ? ' and this track is complete' : ''}.</p><a href="#/sprint" class="btn go">${icon('go')}Run today's Sprint</a></div>`,
      }),
  };
}

export const playerHtml = (label = '') => `
  <div class="player">
    <header class="player-top">
      <a href="#/" class="round-btn" id="exit" aria-label="Close">${icon('x')}</a>
      <div class="segbar" id="prog"><div></div></div>
      <span class="mono muted" id="count">${esc(label)}</span>
    </header>
    <section class="stage" id="stage"></section>
    <footer class="answer-bar" id="bar"></footer>
  </div>`;

// --- Attempt zone: say it (speech recognition) or type it ----------------------------

export function attemptHtml({ placeholder = 'Say it, or type it…' } = {}) {
  return `<div class="attempt">
    ${canListen() ? `<button class="mic-btn" data-act="mic" aria-label="Speak"><span class="mic-ic">${icon('mic')}</span><span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></button>` : ''}
    <input class="typed" id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" lang="fr" placeholder="${esc(placeholder)}">
  </div>`;
}

export function bindMic(btn, input, onDone) {
  if (btn._ctl) return btn._ctl.stop();
  btn.classList.add('recording');
  const before = input.value;
  btn._ctl = listen({
    continuous: false,
    onText: (t) => (input.value = t),
    onEnd: (t) => {
      btn.classList.remove('recording');
      btn._ctl = null;
      if (!t) input.value = before;
      onDone?.(t);
    },
  });
  if (!btn._ctl) btn.classList.remove('recording');
}

// --- The player ----------------------------------------------------------------------------

export function mountPlayer(root, steps, { exit = '#/', empty = '', renderers = {}, onFinish, finishHtml, finishBar } = {}) {
  const stage = root.querySelector('#stage');
  const bar = root.querySelector('#bar');
  root.querySelector('#exit').href = exit;
  const graded = new Set();
  const stats = { right: 0, total: 0, xp: 0 };
  let i = 0;

  if (!steps.length) {
    stage.innerHTML = empty;
    return;
  }

  const ctx = {
    stage,
    bar,
    steps,
    stats,
    get index() {
      return i;
    },
    next,
    // Grade a practice card once per session; a miss comes back a few steps later.
    record(step, g) {
      if (step.type === 'intro' || step.retry || graded.has(step.id) || !step.item) return;
      graded.add(step.id);
      grade(step.id, g);
      if (g > 0 && step.item.fr) recordVocab(step.item.fr, 'l');
      if (g === 0 && step.item.fr) noteMiss(step.item.fr);
      stats.total += 1;
      if (g > 0) stats.right += 1;
      ctx.xp(g > 0 ? 2 : 1);
      if (g === 0) {
        const type = step.item.kind === 'conj' ? step.type : step.item.photo ? 'photo' : step.item.kind === 'upgrade' ? 'upgrade' : step.item.en ? 'meaning' : 'speak';
        const retry = { ...makeQuestion(step.item, type), retry: true };
        steps.splice(Math.min(steps.length, i + 3), 0, retry);
      }
    },
    xp(n) {
      stats.xp += n;
      addXp(n);
    },
    score(ok) {
      stats.total += 1;
      if (ok) stats.right += 1;
    },
    continueBtn(label = 'Continue') {
      bar.className = 'answer-bar';
      bar.innerHTML = `<button class="btn primary wide" data-act="next">${label}${icon('next')}</button>`;
      bar.querySelector('button').focus({ preventScroll: true });
    },
    feedback(ok, { fr: f, en = '', extra = '', say = true } = {}) {
      bar.className = `answer-bar ${ok ? 'good' : 'bad'}`;
      bar.innerHTML = `<div class="fb">
          <strong>${ok === 'typo' ? 'Almost. Watch the spelling' : ok ? pick(['Exactement.', 'Parfait.', 'Bien joué.', 'Nickel.']) : 'Not quite'}</strong>
          ${f ? `<div class="fb-answer">${fr(f)} ${playBtn(f)}${en ? `<span class="muted"> · ${esc(en)}</span>` : ''}</div>` : ''}
          ${extra}
        </div>
        <button class="btn primary" data-act="next">Continue${icon('next')}</button>`;
      bar.querySelector('[data-act="next"]').focus({ preventScroll: true });
      (ok ? pop : shake)(bar.querySelector('.fb'));
      if (say && f) speak(f);
    },
  };

  function progress() {
    const fill = root.querySelector('#prog > div');
    fill.style.width = `${(i / steps.length) * 100}%`;
    root.querySelector('#count').textContent = i < steps.length ? `${i + 1}/${steps.length}` : '';
  }

  function show() {
    stop();
    bar.className = 'answer-bar';
    bar.innerHTML = '';
    progress();
    if (i >= steps.length) return finish();
    const step = steps[i];
    const render = renderers[step.type] || BUILT_IN[step.type];
    render(step, ctx);
    swapIn(stage);
    enter(stage, { y: 10, gap: 0.05 });
  }

  function next() {
    i += 1;
    show();
    window.scrollTo({ top: 0 });
  }

  function finish() {
    onFinish?.(stats);
    const pct = stats.total ? Math.round((stats.right / stats.total) * 100) : 100;
    stage.innerHTML =
      finishHtml?.(stats) ||
      `<div class="center done">
        <p class="eyebrow">Session complete</p>
        <div class="big-num">${pct}<span>%</span></div>
        <p class="muted">${stats.right} of ${plural(stats.total, 'card')} right · +${stats.xp} xp${dueCount() ? ` · ${plural(dueCount(), 'review')} still due` : ''}</p>
        <p>Now use it: try these moves in a conversation.</p>
      </div>`;
    bar.innerHTML = finishBar || `<a class="btn" href="${exit}">Done</a><a class="btn primary" href="#/coach/chat/cousin">${icon('coach')}Chat now</a>`;
    enter(stage, { y: 18 });
  }

  // Shared events.
  on(root, 'click', '[data-act="next"]', () => next());
  on(root, 'click', '[data-act="mic"]', (el) => bindMic(el, stage.querySelector('#typed'), () => stage.querySelector('#typed')?.dispatchEvent(new Event('attempt'))));
  const onKey = (e) => {
    if (!document.body.contains(root)) return document.removeEventListener('keydown', onKey);
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const n = Number(e.key);
    const opts = stage.querySelectorAll('.option:not([disabled])');
    if (n >= 1 && n <= opts.length) opts[n - 1].click();
  };
  document.addEventListener('keydown', onKey);
  show();
  return ctx;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// --- Built-in step types (practice cards) -------------------------------------------------------

function header(step, label) {
  const it = step.item;
  const tag = it?.fn ? fnChip(it.fn, { small: true }) : it ? `<span class="chip sm">${esc(itemLabel(it))}</span>` : '';
  return `<div class="q-head"><span class="q-type mono">${step.retry ? 'Try again' : esc(label || TYPE_LABEL[step.type] || '')}</span>${tag}</div>`;
}

const exHtml = (it) => (it.ex?.fr ? `<div class="ex"><div class="ex-fr">${fr(it.ex.fr)} ${playBtn(it.ex.fr)}</div>${it.ex.en ? `<div class="ex-en">${esc(it.ex.en)}</div>` : ''}</div>` : '');
const regLabel = (r) => ({ fam: 'casual', cour: 'everyday', sout: 'formal' })[r] || '';

// Multiple choice, used by built-ins and by the Sprint.
export function choices(ctx, { options, answer, onAnswer, label = (o) => fr(o) }) {
  const box = document.createElement('div');
  box.className = 'options';
  box.innerHTML = options.map((o, n) => `<button class="option" data-opt="${esc(o)}"><span class="key mono">${n + 1}</span><span>${label(o)}</span></button>`).join('');
  box.addEventListener('click', (e) => {
    const el = e.target.closest('.option');
    if (!el || box.dataset.done) return;
    box.dataset.done = '1';
    const ok = el.dataset.opt === answer;
    box.querySelectorAll('.option').forEach((b) => {
      b.disabled = true;
      if (b.dataset.opt === answer) b.classList.add('right');
    });
    if (!ok) el.classList.add('wrong');
    onAnswer(ok);
  });
  ctx.stage.append(box);
}

const photoHtml = (id) => `<figure class="q-photo"><img data-photo="${esc(id)}" alt="The picture to name"></figure>`;

const BUILT_IN = {
  intro(step, ctx) {
    const it = step.item;
    const status = statusOf(state, it.id);
    ctx.stage.innerHTML = `${header(step)}
      <div class="q-card intro" ${it.fn ? `style="${hueStyle(FN_BY_ID.get(it.fn)?.hue ?? 0)}"` : ''}>
        ${it.photo ? photoHtml(it.photo) : ''}
        <div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>
        <div class="q-en">${esc(it.en)} ${regBadge(it.reg)}</div>
        ${exHtml(it)}
        ${status ? `<p class="note">${esc(status)}</p>` : ''}
        ${it.note ? `<p class="note">${esc(it.note)}</p>` : ''}
        ${it.kind === 'upgrade' ? `<p class="note">Instead of <span class="strike">${fr(it.plain)}</span>. Refined: ${fr(it.refined[0])}</p>` : ''}
      </div>`;
    ctx.continueBtn('Got it');
    if (it.photo) hydratePhotos(ctx.stage);
    speak(it.fr);
  },

  photo(step, ctx) {
    const it = step.item;
    mc(step, ctx, `<p class="q-ask">Which word is this?</p>${photoHtml(it.photo)}${it.en ? `<p class="muted q-gloss">${esc(it.en)}</p>` : ''}`, (o) => fr(o), `<p class="note">${esc(it.note || '')}</p>`);
    hydratePhotos(ctx.stage, 'The photo is on another device.');
  },
  'photo-type'(step, ctx) {
    const it = step.item;
    ctx.stage.innerHTML = `${header(step)}<div class="q-card">
        <p class="q-ask">What is this in French?</p>
        ${photoHtml(it.photo)}
        ${it.en ? `<p class="muted q-gloss">${esc(it.en)}</p>` : ''}
        ${attemptHtml({ placeholder: 'Type it in French (accents optional)…' })}
      </div>`;
    hydratePhotos(ctx.stage, 'The photo is on another device.');
    ctx.bar.innerHTML = `<button class="btn" data-k="dunno">Show me</button><button class="btn primary" data-k="check">Check</button>`;
    const input = ctx.stage.querySelector('#typed');
    input.focus({ preventScroll: true });
    const check = (giveUp) => {
      if (!giveUp && !input.value.trim()) return input.focus();
      const res = giveUp ? 'wrong' : checkTyped(input.value, [step.answer]);
      input.disabled = true;
      input.classList.add(res === 'wrong' ? 'bad' : 'good');
      ctx.record(step, res === 'correct' ? 2 : res === 'typo' ? 1 : 0);
      ctx.feedback(res === 'correct' ? true : res === 'typo' ? 'typo' : false, { fr: it.fr, en: it.en });
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !input.disabled && (e.preventDefault(), check()));
    ctx.bar.querySelector('[data-k="check"]').addEventListener('click', () => check());
    ctx.bar.querySelector('[data-k="dunno"]').addEventListener('click', () => check(true));
  },

  meaning(step, ctx) {
    mc(step, ctx, `<div class="q-fr">${fr(step.item.fr)} ${playBtn(step.item.fr)}</div>`, (o) => esc(o));
    speak(step.item.fr);
  },
  function(step, ctx) {
    const it = step.item;
    mc(step, ctx, `<p class="q-ask">In a conversation, what is this phrase doing?</p><div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>${it.ex ? `<p class="q-context">${fr(it.ex.fr)}</p>` : ''}`, (o) => esc(o), `<p class="muted">${esc(FN_BY_ID.get(it.fn).what)}</p>`);
  },
  cloze(step, ctx) {
    const it = step.item;
    mc(step, ctx, `<p class="q-ask">Which phrase completes the sentence?</p><div class="q-cloze">${fr(step.cloze.before)}<span class="blank"></span>${fr(step.cloze.after)}</div><p class="muted">${esc(it.ex.en)}</p>`);
  },

  produce(step, ctx) {
    const it = step.item;
    ctx.stage.innerHTML = `${header(step)}<div class="q-card">
        <p class="q-ask">How would you say this in French?</p>
        <div class="q-en big">${esc(it.en)}</div>
        ${it.fn ? `<p class="muted">Hint: a "${esc(FN_BY_ID.get(it.fn)?.name)}" move${it.reg ? `, ${esc(regLabel(it.reg))}` : ''}.</p>` : ''}
        ${attemptHtml({ placeholder: 'Type it in French (accents optional)…' })}
      </div>`;
    ctx.bar.innerHTML = `<button class="btn" data-k="dunno">Show me</button><button class="btn primary" data-k="check">Check</button>`;
    const input = ctx.stage.querySelector('#typed');
    input.focus({ preventScroll: true });
    const check = (giveUp) => {
      if (!giveUp && !input.value.trim()) return input.focus();
      const res = giveUp ? 'wrong' : checkTyped(input.value, [step.answer]);
      input.disabled = true;
      input.classList.add(res === 'wrong' ? 'bad' : 'good');
      ctx.record(step, res === 'correct' ? 2 : res === 'typo' ? 1 : 0);
      ctx.feedback(res === 'correct' ? true : res === 'typo' ? 'typo' : false, { fr: it.fr, en: it.en });
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !input.disabled && (e.preventDefault(), check()));
    ctx.bar.querySelector('[data-k="check"]').addEventListener('click', () => check());
    ctx.bar.querySelector('[data-k="dunno"]').addEventListener('click', () => check(true));
  },

  speak: selfGraded,
  upgrade: selfGraded,

  // Fill the frame: the fixed words are given, you supply the slot.
  fill(step, ctx) {
    const it = step.item;
    const f = FRAME_BY_ID.get(it.frame);
    const [a, b] = f.frame.split('[]');
    ctx.stage.innerHTML = `${header(step)}<div class="q-card">
        <p class="q-ask">Keep the frame. Fill the slot.</p>
        <div class="q-en big">“${esc(it.en)}”</div>
        <div class="fill-line"><span class="an an-frame">${esc(a.trim())}</span><input class="typed slot-input" id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" lang="fr" placeholder="${esc(SLOTS[f.slot].label)}">${b.trim() ? `<span class="an an-frame">${esc(b.trim())}</span>` : ''}</div>
        <p class="hint"><span class="an an-slot">${esc(SLOTS[f.slot].label)}</span> ${esc(SLOTS[f.slot].hint)}</p>
      </div>`;
    ctx.bar.innerHTML = `<button class="btn" data-k="dunno">Show me</button><button class="btn primary" data-k="check">Check</button>`;
    const input = ctx.stage.querySelector('#typed');
    input.focus({ preventScroll: true });
    const check = (giveUp) => {
      const v = input.value.trim();
      if (!giveUp && !v) return input.focus();
      let res = giveUp ? 'wrong' : checkTyped(v, [it.fill]);
      if (res === 'wrong' && !giveUp) res = checkTyped(v, [it.fr]);
      if (res === 'wrong' && !giveUp && Math.max(similarity(v, it.fill), similarity(v, it.fr)) >= 0.8) res = 'typo';
      input.disabled = true;
      input.classList.add(res === 'wrong' ? 'bad' : 'good');
      ctx.record(step, res === 'correct' ? 2 : res === 'typo' ? 1 : 0);
      const elided = /\b(de|que)$/i.test(a.trim()) && /\b[dq]u?'/.test(it.fr.slice(a.trim().length - 4, a.trim().length + 3));
      ctx.feedback(res === 'correct' ? true : res === 'typo' ? 'typo' : false, {
        fr: it.fr,
        en: it.en,
        extra: elided ? '<p>Before a vowel, <strong>de</strong> becomes <strong>d\'</strong> and <strong>que</strong> becomes <strong>qu\'</strong>.</p>' : '',
      });
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !input.disabled && (e.preventDefault(), check()));
    input.addEventListener('attempt', () => check());
    ctx.bar.querySelector('[data-k="check"]').addEventListener('click', () => check());
    ctx.bar.querySelector('[data-k="dunno"]').addEventListener('click', () => check(true));
  },
};

// --- Conjugation: pick the form, then type it ---------------------------------------------------

const PERSON_LABEL = ['je', 'tu', 'il / elle', 'nous', 'vous', 'ils / elles'];
const conjPrompt = (it) => `<div class="conj-prompt">
    <span class="conj-verb" lang="fr">${esc(it.verb)}</span>
    <span class="conj-tense">${esc(TENSES[it.tense].label)}</span>
    <span class="conj-person" lang="fr">${esc(PERSON_LABEL[it.person])}</span>
  </div>
  <p class="q-en">${esc(it.en)}</p>`;
const conjNote = (it) => (it.note ? `<p class="note">${esc(it.note)}</p>` : '');

Object.assign(BUILT_IN, {
  'conj-pick'(step, ctx) {
    mc(step, ctx, `<p class="q-ask">Which form fits?</p>${conjPrompt(step.item)}`, undefined, conjNote(step.item));
  },
  conj(step, ctx) {
    const it = step.item;
    ctx.stage.innerHTML = `${header(step)}<div class="q-card">
        <p class="q-ask">Type the form.</p>
        ${conjPrompt(it)}
        ${attemptHtml({ placeholder: `${PERSONS[it.person]} … (accents optional)` })}
      </div>`;
    ctx.bar.innerHTML = `<button class="btn" data-k="dunno">Show me</button><button class="btn primary" data-k="check">Check</button>`;
    const input = ctx.stage.querySelector('#typed');
    input.focus({ preventScroll: true });
    const check = (giveUp) => {
      if (input.disabled) return;
      if (!giveUp && !input.value.trim()) return input.focus();
      const { result, other } = giveUp ? { result: 'wrong', other: null } : checkForm(input.value, it.verb, it.tense, it.person);
      const ok = result === 'correct';
      input.disabled = true;
      input.classList.add(ok ? 'good' : 'bad');
      ctx.record(step, ok ? 2 : 0);
      const which = other ? `<p>That’s the <strong>${esc(TENSES[other.tense].label)}</strong>${other.person !== it.person ? ` for <span lang="fr">${esc(PERSON_LABEL[other.person])}</span>` : ''}.</p>` : '';
      ctx.feedback(ok, { fr: it.fr, en: it.en, extra: `${which}${conjNote(it)}` });
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !input.disabled && (e.preventDefault(), check()));
    input.addEventListener('attempt', () => check());
    ctx.bar.querySelector('[data-k="check"]').addEventListener('click', () => check());
    ctx.bar.querySelector('[data-k="dunno"]').addEventListener('click', () => check(true));
  },
});

function mc(step, ctx, prompt, label, extra = '') {
  const it = step.item;
  ctx.stage.innerHTML = `${header(step)}<div class="q-card">${prompt}</div>`;
  choices(ctx, {
    options: step.options,
    answer: step.answer,
    label,
    onAnswer: (ok) => {
      ctx.record(step, ok ? 2 : 0);
      ctx.feedback(ok, { fr: it.fr, en: it.en, extra });
    },
  });
}

function selfGraded(step, ctx) {
  const it = step.item;
  const isUp = step.type === 'upgrade';
  ctx.stage.innerHTML = `${header(step)}<div class="q-card">
      ${isUp ? `<p class="q-ask">How would a native say this more naturally?</p><div class="q-fr plain">${fr(it.plain)}</div><p class="muted">${esc(it.en)}</p>` : `<p class="q-ask">Say it out loud in French, then check.</p><div class="q-en big">${esc(it.en)}</div>${it.fn ? `<p class="muted">A "${esc(FN_BY_ID.get(it.fn)?.name)}" move.</p>` : ''}`}
      ${attemptHtml()}
      <div id="reveal" class="reveal" hidden>
        ${isUp ? `<div class="reveal-row">${regBadge('fam')} ${it.natural.map((t) => `<div class="q-fr">${fr(t)} ${playBtn(t)}</div>`).join('')}</div><div class="reveal-row">${regBadge('sout')} ${it.refined.map((t) => `<div class="q-fr small">${fr(t)} ${playBtn(t)}</div>`).join('')}</div>${it.note ? `<p class="note">${esc(it.note)}</p>` : ''}` : `<div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>${exHtml(it)}`}
      </div>
    </div>`;
  ctx.bar.innerHTML = `<button class="btn primary wide" data-k="reveal">Show answer</button>`;
  ctx.bar.querySelector('[data-k="reveal"]').addEventListener('click', () => {
    const rv = ctx.stage.querySelector('#reveal');
    rv.hidden = false;
    enter(rv);
    speak(isUp ? it.natural[0] : it.fr);
    gradeBar(ctx, (g) => {
      ctx.record(step, g);
      ctx.next();
    });
  });
}

export function gradeBar(ctx, onGrade, labels = ['Missed it', 'Hard', 'Good', 'Easy']) {
  ctx.bar.className = 'answer-bar';
  ctx.bar.innerHTML = `<p class="muted grade-q">How did you do?</p><div class="grades">${labels.map((l, g) => `<button class="btn g${g}" data-g="${g}">${l}</button>`).join('')}</div>`;
  ctx.bar.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => onGrade(Number(b.dataset.g))));
}
