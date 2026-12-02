// Placement conversation: pick any topic and a time limit, then just talk.
// Your first message starts the clock. The partner is a native speaker who
// only simplifies (then translates) when you clearly don't follow. When the
// time is up, the conversation is assessed and you get a CEFR placement.

import { FN_BY_ID } from '../data/functions.js';
import { state, save, addChatXp, chatXpToday } from '../store.js';
import { messageXp, placementFinishXp } from '../xp.js';
import { aiStatus, post } from '../api.js';
import { maybeGenerateScene } from '../custom-scenes.js';
import { canListen, listen } from '../speech.js';
import { recordVocab } from '../vocab.js';
import { seedFromPlacement } from '../knowledge.js';
import { enter, pop } from '../anim.js';
import { esc, fr, frPlain, on, icon, hueStyle, toast, plural } from '../ui.js';
import { avatar } from '../avatars.js';
import { renderPlacementTest, renderTestReport } from './placement-test.js';

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CEFR_NAME = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced', C2: 'Mastery' };
const TOPICS = ['Ma ville', 'Le travail', 'La musique', 'Un voyage récent', 'Le sport', 'La cuisine', 'Les séries', 'La famille', 'L’actualité', 'Mes projets'];
const LANGS = ['English', 'Español', 'Português', 'Lingala', 'Kiswahili', 'العربية', 'Deutsch', 'Italiano', '中文', 'Other…'];
const DURATIONS = [3, 5, 10, 15];

// The app's levels (coach and scenes) go from A1 to C1; a C2 result gets C1 content.
export const appLevel = (cefr) => (cefr === 'C2' ? 'C1' : cefr);
export const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function chatStats(messages) {
  const mine = messages.filter((m) => m.role === 'user');
  const words = mine.reduce((n, m) => n + m.text.split(/\s+/).filter(Boolean).length, 0);
  const theirs = messages.filter((m) => m.role === 'assistant');
  return {
    turns: mine.length,
    words,
    simplified: theirs.filter((m) => m.support === 'simplified').length,
    translated: theirs.filter((m) => m.support === 'translated').length,
  };
}

// --- Setup ---------------------------------------------------------------------------

export function renderPlacement(id) {
  if (id === 'test') return renderPlacementTest();
  if (id) return renderReportPage(id);
  const s = state.settings;
  const native = s.nativeLanguage || 'English';
  const known = LANGS.includes(native);
  const past = state.placements || [];
  const html = `
  <a href="#/chat?with=ai" class="back">${icon('back')}Chat</a>
  <header class="page-head">
    <p class="eyebrow">Placement conversation</p>
    <h1>Just talk.<br>We'll find your level.</h1>
    <p class="lede">Pick any topic and a time limit. Chat with a native speaker like you would with a new friend. There are no corrections and no hints: it's assessed quietly in the background. If you get lost, they'll say it more simply, and only translate if you really need it.</p>
  </header>
  ${'<div id="aiStatus"></div>'}
  <a class="card acct-link" href="#/placement/test">${icon('go')}<span><strong>Take the placement test (no AI)</strong><small>Adaptive questions on vocabulary, grammar and reading, in 3 to 15 minutes. Works offline and doesn’t use your AI allowance.</small></span>${icon('next')}</a>
  <form class="card setup" id="setup">
    <label>What do you want to talk about?
      <input name="topic" id="topic" maxlength="200" placeholder="Anything: your job, football, a film, your city…" autocomplete="off" required>
    </label>
    <div class="chips topic-chips">${TOPICS.map((t) => `<button type="button" class="chip" data-topic="${esc(t)}">${esc(t)}</button>`).join('')}</div>

    <fieldset class="seg-field"><legend>How long?</legend>
      <div class="seg">${DURATIONS.map((m) => `<label><input type="radio" name="minutes" value="${m}"${m === 5 ? ' checked' : ''}><span>${m} min</span></label>`).join('')}</div>
    </fieldset>

    <label>Your own language <small>Only used if you really get stuck.</small>
      <select name="lang" id="lang">${LANGS.map((l) => `<option${(known ? native === l : l === 'Other…') ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
    </label>
    <label id="otherWrap"${known ? ' hidden' : ''}>Which language?
      <input name="other" id="other" maxlength="40" value="${known ? '' : esc(native)}" autocomplete="off">
    </label>

    <div class="setup-go">
      <button class="btn go big" type="submit">${icon('go')}Start the conversation</button>
      <span class="muted">The clock starts when you send your first message.</span>
    </div>
  </form>
  ${
    past.length
      ? `<h2 class="section-title">Your placements</h2><div class="list">${past
          .map((p) => `<a class="list-row" href="#/placement/${p.id}"><span class="lvl-mini">${p.report ? esc(p.report.level) : '…'}</span><div><strong>${esc(p.topic)}</strong><span>${new Date(p.at).toLocaleDateString('en', { day: 'numeric', month: 'short' })} · ${p.minutes} min${p.report ? ` · ${esc(CEFR_NAME[p.report.level] || '')}` : ' · not assessed'}</span></div>${icon('next', 'chev')}</a>`)
          .join('')}</div>`
      : ''
  }`;

  const bind = (root) => {
    statusBanner(root);
    const form = root.querySelector('#setup');
    const topic = root.querySelector('#topic');
    on(root, 'click', '[data-topic]', (el) => {
      topic.value = el.dataset.topic;
      root.querySelectorAll('[data-topic]').forEach((c) => c.classList.toggle('on', c === el));
    });
    root.querySelector('#lang').addEventListener('change', (e) => {
      root.querySelector('#otherWrap').hidden = e.target.value !== 'Other…';
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const lang = f.get('lang') === 'Other…' ? String(f.get('other') || '').trim() || 'English' : f.get('lang');
      state.settings.nativeLanguage = lang;
      save();
      startLive(root.querySelector('.page') || root, { topic: String(f.get('topic')).trim(), minutes: Number(f.get('minutes')), native: lang });
    });
  };
  return { html, bind };
}

async function statusBanner(root) {
  const el = root.querySelector('#aiStatus');
  if (!el) return;
  const s = await aiStatus();
  if (s.offline) el.innerHTML = `<div class="banner">${icon('globe')}<span>You're offline. The placement conversation needs a connection.</span></div>`;
  else if (!s.ai) el.innerHTML = `<div class="banner">${icon('coach')}<span>The AI partner is switched off on this server. Add an Anthropic API key to the Worker to use placement conversations (see the README).</span></div>`;
  else if (s.code && !state.settings.accessCode) el.innerHTML = `<div class="banner">${icon('settings')}<span>This server is protected. <a href="#/settings">Enter your access code in Settings</a>.</span></div>`;
}

// --- Live conversation ------------------------------------------------------------------

export function bubble(m, { plain = false } = {}) {
  const f = plain ? frPlain : fr;
  if (m.role === 'user') return `<div class="msg b"><div class="bubble"><div class="fr-line">${f(m.text)}</div></div></div>`;
  const parts = m.segments
    .map((p) => (p.lang === 'native' ? `<div class="native-line" lang="und"><span class="mono">${esc(m.native || 'Translation')}</span>${esc(p.text)}</div>` : `<div class="fr-line">${f(p.text)}</div>`))
    .join('');
  const frText = m.segments.filter((p) => p.lang === 'fr').map((p) => p.text).join(' ');
  return `<div class="msg a${m.support === 'translated' ? ' translated' : ''}">${avatar('placement', { hue: 30, size: 'sm' })}<div class="bubble">${parts}</div><button class="icon-btn play" data-say="${esc(frText)}" aria-label="Listen">${icon('play')}</button></div>`;
}

function startLive(root, { topic, minutes, native }) {
  const session = { id: `pl.${Date.now().toString(36)}`, at: Date.now(), topic, minutes, native, elapsed: 0, messages: [], report: null };
  let startedAt = 0;
  let tick = null;
  let busy = false;
  let ended = false;

  root.innerHTML = `
  <div class="placement-live">
    <header class="pl-head">
      <div><p class="eyebrow">Placement · ${esc(topic)}</p><h2>Conversation avec Chloé</h2></div>
      <div class="pl-timer" id="timer" aria-live="off"><span class="pl-time">${clock(minutes * 60)}</span><span class="pl-sub mono">Text first to start</span><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" class="pl-ring-bg"/><circle cx="18" cy="18" r="16" class="pl-ring" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg></div>
    </header>
    <div class="convo chat pl-chat" id="msgs">
      <p class="pl-hint">Say hello and start talking about <strong>${esc(topic)}</strong>. Write in French. Your first message starts the ${minutes}-minute clock.</p>
    </div>
    <div class="pl-quick"><button type="button" class="chip" data-quick="Pardon ? Je n'ai pas compris.">Pardon ? Je n'ai pas compris.</button></div>
    <form class="composer" id="composer">
      ${canListen() ? `<button type="button" class="icon-btn" data-act="mic" aria-label="Dictate in French">${icon('mic')}</button>` : ''}
      <textarea id="input" rows="1" maxlength="600" placeholder="Écris en français…" lang="fr" autocomplete="off"></textarea>
      <button class="btn primary" type="submit" id="send">Send</button>
    </form>
    <div class="pl-foot"><button type="button" class="btn sm" data-act="end" hidden>End and get my level</button></div>
  </div>`;
  enter(root.querySelector('.placement-live'), { y: 12 });

  const msgs = root.querySelector('#msgs');
  const hint = msgs.innerHTML;
  const input = root.querySelector('#input');
  const timerEl = root.querySelector('#timer');
  const scroll = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
  const render = (typing = false) => {
    const empty = !session.messages.length && !typing;
    msgs.innerHTML = (empty ? hint : '') + session.messages.map((m) => bubble(m, { plain: true })).join('') + (typing ? `<div class="msg a typing">${avatar('placement', { hue: 30, size: 'sm' })}<div class="bubble"><span class="dots"><i></i><i></i><i></i></span></div></div>` : '');
    scroll();
  };
  const elapsed = () => (startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0);
  const updateTimer = () => {
    const left = minutes * 60 - elapsed();
    timerEl.querySelector('.pl-time').textContent = clock(left);
    timerEl.querySelector('.pl-sub').textContent = startedAt ? 'left' : 'Text first to start';
    timerEl.querySelector('.pl-ring').setAttribute('stroke-dashoffset', String(Math.min(100, (elapsed() / (minutes * 60)) * 100)));
    timerEl.classList.toggle('low', startedAt && left <= 30);
    if (startedAt && left <= 0 && !busy) finish();
  };

  const start = () => {
    startedAt = Date.now();
    tick = setInterval(() => {
      if (!document.body.contains(timerEl)) return clearInterval(tick);
      updateTimer();
    }, 500);
    timerEl.classList.add('running');
    updateTimer();
    pop(timerEl);
    root.querySelector('[data-act="end"]').hidden = false;
  };

  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(140, input.scrollHeight)}px`;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      root.querySelector('#composer').requestSubmit();
    }
  });
  on(root, 'click', '[data-quick]', (el) => {
    input.value = el.dataset.quick;
    root.querySelector('#composer').requestSubmit();
  });
  on(root, 'click', '[data-act="end"]', () => !busy && finish());
  on(root, 'click', '[data-act="mic"]', (el) => {
    if (el._ctl) return el._ctl.stop();
    const before = input.value ? input.value + ' ' : '';
    el.classList.add('recording');
    el._ctl = listen({
      onText: (t) => (input.value = before + t),
      onEnd: () => {
        el.classList.remove('recording');
        el._ctl = null;
      },
    });
    if (!el._ctl) el.classList.remove('recording');
  });

  root.querySelector('#composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy || ended) return;
    if (!startedAt) start();
    busy = true;
    input.value = '';
    input.style.height = 'auto';
    session.messages.push({ role: 'user', text });
    recordVocab(text, 'u');
    render(true);
    const lastSupport = [...session.messages].reverse().find((m) => m.role === 'assistant')?.support || 'none';
    try {
      const res = await post('/api/placement/turn', { topic, minutes, native, elapsed: elapsed(), lastSupport, messages: session.messages });
      // XP is earned quietly: no verdicts during a test, so effort is what counts.
      const mine = session.messages[session.messages.length - 1];
      const score = messageXp({ text, previous: session.messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.text), earnedToday: chatXpToday() });
      mine.xp = score.xp;
      mine.xpWhy = score.reasons;
      session.xp = (session.xp || 0) + score.xp;
      addChatXp(score.xp);
      session.messages.push({ role: 'assistant', segments: res.reply, support: res.support, signal: res.signal, native });
      render();
    } catch (err) {
      session.messages.pop();
      input.value = text;
      render();
      toast(err.message);
    }
    busy = false;
    if (startedAt && elapsed() >= minutes * 60) finish();
    else input.focus({ preventScroll: true });
  });

  async function finish() {
    if (ended) return;
    ended = true;
    clearInterval(tick);
    session.elapsed = Math.min(elapsed(), minutes * 60);
    root.querySelector('#composer').remove();
    root.querySelector('.pl-quick').remove();
    root.querySelector('.pl-foot').innerHTML = '';
    timerEl.querySelector('.pl-time').textContent = clock(minutes * 60 - session.elapsed);
    timerEl.querySelector('.pl-sub').textContent = 'stopped';
    if (!session.messages.some((m) => m.role === 'user')) {
      msgs.insertAdjacentHTML('beforeend', `<p class="pl-hint">Nothing to assess yet. <a class="link" href="#/placement">Start again</a></p>`);
      return;
    }
    msgs.insertAdjacentHTML('beforeend', `<div class="pl-end"><span class="mono">Temps écoulé</span><p>Merci pour cette conversation ! Analysing how it went…</p><span class="dots"><i></i><i></i><i></i></span></div>`);
    scroll();
    state.placements = [session, ...(state.placements || [])].slice(0, 12);
    save();
    try {
      session.report = await post('/api/placement/report', { topic, minutes, native, elapsed: session.elapsed, messages: session.messages });
      applyLevel(session.report);
      const bonus = placementFinishXp(session.elapsed, minutes);
      session.xp = (session.xp || 0) + bonus;
      addChatXp(bonus);
      save();
      maybeGenerateScene('placement'); // the topic they chose can shape a personal scene
      location.hash = `#/placement/${session.id}`;
    } catch (err) {
      save();
      msgs.querySelector('.pl-end').innerHTML = `<span class="mono">Temps écoulé</span><p>${esc(err.message)}</p><button class="btn sm" data-act="retry">Try the assessment again</button>`;
      on(msgs, 'click', '[data-act="retry"]', () => {
        ended = false;
        msgs.querySelector('.pl-end').remove();
        finish();
      });
    }
  }
}

function applyLevel(report) {
  const lvl = appLevel(report.level);
  if (lvl) state.settings.level = lvl;
  seedFromPlacement(report.level); // common words below this level start as known
}

// --- Report -------------------------------------------------------------------------------

function renderReportPage(id) {
  const p = (state.placements || []).find((x) => x.id === id);
  if (!p) return { html: '' };
  if (p.kind === 'test') return renderTestReport(p);
  const stats = chatStats(p.messages);
  if (!p.report) {
    return {
      html: `<a href="#/placement" class="back">${icon('back')}Placement</a><h1>${esc(p.topic)}</h1><p class="lede">This conversation wasn't assessed yet.</p><button class="btn primary" data-act="assess">Assess it now</button><div id="err"></div>`,
      bind: (root) =>
        on(root, 'click', '[data-act="assess"]', async (el) => {
          el.disabled = true;
          el.textContent = 'Assessing…';
          try {
            p.report = await post('/api/placement/report', { topic: p.topic, minutes: p.minutes, native: p.native, elapsed: p.elapsed, messages: p.messages });
            applyLevel(p.report);
            save();
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          } catch (err) {
            el.disabled = false;
            el.textContent = 'Assess it now';
            root.querySelector('#err').innerHTML = `<div class="card error">${esc(err.message)}</div>`;
          }
        }),
    };
  }
  const r = p.report;
  const pos = (l) => CEFR.indexOf(l);
  const bandShift = { low: 0.2, mid: 0.5, high: 0.8 }[r.band] ?? 0.5;
  const skills = [
    ['comprehension', 'Understanding'],
    ['range', 'Vocabulary & range'],
    ['accuracy', 'Accuracy'],
    ['fluency', 'Fluency'],
    ['interaction', 'Interaction'],
  ];
  const html = `
  <a href="#/placement" class="back">${icon('back')}Placement</a>
  <section class="pl-result">
    <div class="pl-level">
      <span class="eyebrow on-stage">Your level · ${esc(r.confidence)} confidence</span>
      <div class="pl-big">${esc(r.level)}</div>
      <div class="pl-name">${esc(CEFR_NAME[r.level] || '')}${r.band === 'high' ? ', close to ' + esc(CEFR[pos(r.level) + 1] || '') : r.band === 'low' ? ', early stage' : ''}</div>
      <div class="cefr-scale" aria-hidden="true">${CEFR.map((l) => `<span class="${l === r.level ? 'on' : ''}">${l}</span>`).join('')}<i style="left:${((pos(r.level) + bandShift) / CEFR.length) * 100}%"></i></div>
    </div>
    <div class="pl-meta">
      <p class="lede">${esc(r.summary)}</p>
      <p class="mono muted">${p.xp ? `+${p.xp} xp · ` : ''}${esc(p.topic)} · ${clock(p.elapsed)} · ${plural(stats.turns, 'message')} · ${stats.words} words · simplified ${stats.simplified}× · translated ${stats.translated}×</p>
      <p class="note">Your coach and chat partners now speak to you at <strong>${esc(appLevel(r.level))}</strong>. You can change this in Settings.</p>
    </div>
  </section>

  <h2 class="section-title">Skill by skill</h2>
  <div class="skills">${skills
    .map(([k, label]) => {
      const sk = r.skills?.[k];
      if (!sk) return '';
      return `<div class="skill"><div class="skill-top"><strong>${label}</strong><span class="pill">${esc(sk.level)}</span></div><div class="skill-bar"><i style="width:${((pos(sk.level) + 1) / CEFR.length) * 100}%"></i></div><p>${esc(sk.note)}</p></div>`;
    })
    .join('')}</div>

  <div class="grid-2">
    <div class="card"><h3>What you did well</h3><ul class="ticks">${(r.strengths || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    <div class="card"><h3>Work on next</h3><ol class="nums">${(r.priorities || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
  </div>

  ${
    r.corrections?.length
      ? `<h2 class="section-title">From your conversation</h2><ul class="chunks">${r.corrections.map((c) => `<li><div><span class="strike">${fr(c.said)}</span><strong>${fr(c.better)}</strong><span>${esc(c.why)}</span></div><button class="icon-btn play" data-say="${esc(c.better)}" aria-label="Listen">${icon('play')}</button></li>`).join('')}</ul>`
      : ''
  }

  ${
    r.moves?.length
      ? `<h2 class="section-title">Moves to learn first</h2><div class="chips">${r.moves
          .filter((m) => FN_BY_ID.has(m))
          .map((m) => `<a class="chip fn" style="${hueStyle(FN_BY_ID.get(m).hue)}" href="#/move/${m}">${esc(FN_BY_ID.get(m).name)}</a>`)
          .join('')}</div>`
      : ''
  }

  <div class="card next-step"><p>${esc(r.next_step)}</p><div class="row-actions"><a class="btn go" href="#/sprint">${icon('go')}Start today's Sprint</a><a class="btn" href="#/placement">Take another</a></div></div>

  <details class="card transcript"><summary>Read the conversation</summary><div class="convo chat">${p.messages.map(bubble).join('')}</div></details>`;
  return { html };
}
