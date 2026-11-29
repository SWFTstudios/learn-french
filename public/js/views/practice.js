// Practice: spaced-repetition reviews and learning new items, with exercises
// that move from recognising a phrase to producing it.

import { priorityIds, statusOf } from '../adaptive.js';
import { TRACKS, itemLabel, notebookItem } from '../content.js';
import { FN_BY_ID } from '../data/functions.js';
import { buildSession, makeQuestion, TYPE_LABEL } from '../session.js';
import { state, grade, addXp, dueCount } from '../store.js';
import { checkTyped } from '../answer.js';
import { speak, canListen, listen } from '../speech.js';
import { esc, fr, on, icon, fnChip, regBadge, playBtn, hueStyle, plural } from '../ui.js';

export function renderPractice() {
  const due = dueCount();
  const groups = [...new Set(TRACKS.map((t) => t.group))];
  const priorities=priorityIds(state);
  const nb = state.notebook.length;
  const nbNew = state.notebook.filter((n) => !state.cards[n.id]).length;
  const html = `
  <h1>Practice</h1>
  <p class="lede">Each session mixes your due reviews with a few new items. Exercises get harder as you learn: recognise the meaning, spot what the phrase is doing, complete it in context, then say it yourself.</p>
  <a href="#/practice/go" class="card cta big${due ? '' : ' calm'}">
    <div class="cta-icon">${icon('practice')}</div>
    <div><h3>${due ? `Review ${plural(due, 'card')}` : 'No reviews due'}</h3><p>${due ? 'Spaced repetition: each card comes back just before you would forget it.' : 'Pick something new to learn below.'}</p></div>
    ${icon('next', 'chev')}
  </a>
  ${priorities.length ? `<h2 class="section-title">From your conversations</h2><a class="card cta" href="#/practice/go?track=adaptive"><div><strong>Personalized practice</strong><p>${priorities.length} patterns to revisit from your chats.</p></div>${icon('next','chev')}</a>` : ''}
  ${groups
    .map(
      (g) => `<h2 class="section-title">${esc(g)}</h2>
    <div class="list">${TRACKS.filter((t) => t.group === g)
      .map((t) => {
        const learned = t.ids.filter((id) => state.cards[id]?.reps > 0).length;
        const encountered=t.ids.filter(id=>state.skillEvidence?.[id]?.seen || state.skillEvidence?.[id]?.independent || state.skillEvidence?.[id]?.help).length;
        const left = t.ids.length - learned;
        return `<a class="list-row track" href="#/practice/go?track=${t.id}" style="${hueStyle(t.hue)}">
          <span class="fn-dot"></span>
          <div><strong>${esc(t.name)}</strong><span>${learned} / ${t.ids.length} reviewed${encountered?' · '+encountered+' encountered in chat':''}</span><div class="meter"><div style="width:${(learned / t.ids.length) * 100}%"></div></div></div>
          <span class="pill">${left ? `Learn ${Math.min(5, left)}` : 'Done'}</span>
        </a>`;
      })
      .join('')}</div>`,
    )
    .join('')}
  <h2 class="section-title">My notebook</h2>
  <div class="list">${nb ? `<a class="list-row track" href="#/practice/go?track=notebook"><span class="fn-dot"></span><div><strong>Phrases I collected</strong><span>${plural(nb, 'phrase')}, ${nbNew} new</span></div><span class="pill">${nbNew ? `Learn ${Math.min(5, nbNew)}` : 'Review'}</span></a>` : '<p class="empty">Save phrases from dialogues and the coach to practise them here.</p>'}</div>`;
  return { html };
}

export function renderSession(query) {
  const track = query.get('track');
  const extra = state.notebook.map(notebookItem);
  const steps = buildSession({ cards: state.cards, track, extra, priorities: priorityIds(state) });
  const html = `
  <div class="player">
    <header class="player-top">
      <a href="#/practice" class="icon-btn" aria-label="Close">${icon('x')}</a>
      <div class="meter big"><div id="prog" style="width:0%"></div></div>
      <span class="muted" id="count"></span>
    </header>
    <section class="stage" id="stage"></section>
    <footer class="answer-bar" id="bar"></footer>
  </div>`;

  const bind = (root) => {
    const stage = root.querySelector('#stage');
    const bar = root.querySelector('#bar');
    const graded = new Set();
    let i = 0;
    let right = 0;
    let total = 0;
    let xp = 0;

    if (!steps.length) {
      stage.innerHTML = `<div class="center"><h2>Nothing to practise right now</h2><p class="muted">No reviews are due${track ? ' and this track is complete' : ''}. Pick a track to learn something new.</p><a href="#/practice" class="btn primary">Choose a track</a></div>`;
      return;
    }

    const record = (step, g) => {
      if (step.type === 'intro' || step.retry || graded.has(step.id)) return;
      graded.add(step.id);
      grade(step.id, g);
      total += 1;
      if (g > 0) right += 1;
      const gain = g > 0 ? 2 : 1;
      xp += gain;
      addXp(gain);
      // A miss comes back a few steps later in the same session (not graded again).
      if (g === 0) {
        const retry = { ...makeQuestion(step.item, step.item.kind === 'upgrade' ? 'upgrade' : step.item.en ? 'meaning' : 'speak'), retry: true };
        steps.splice(Math.min(steps.length, i + 3), 0, retry);
      }
    };

    const next = () => {
      i += 1;
      show();
    };
    const continueBtn = (label = 'Continue') => {
      bar.innerHTML = `<button class="btn primary wide" data-act="next">${label}</button>`;
      bar.querySelector('button').focus();
    };
    const feedback = (ok, step, extraHtml = '') => {
      bar.className = `answer-bar ${ok === true ? 'good' : ok === 'typo' ? 'good' : 'bad'}`;
      const it = step.item;
      bar.innerHTML = `<div class="fb">
          <strong>${ok === true ? 'Correct!' : ok === 'typo' ? 'Almost: watch the spelling' : 'Not quite'}</strong>
          <div class="fb-answer">${fr(it.fr)} ${playBtn(it.fr)}<span class="muted"> · ${esc(it.en)}</span></div>
          ${extraHtml}
        </div>
        <button class="btn primary" data-act="next">Continue</button>`;
      bar.querySelector('[data-act="next"]').focus();
      speak(it.fr);
    };

    function header(step) {
      const it = step.item;
      const tag = it.fn ? fnChip(it.fn, { small: true }) : `<span class="chip sm">${esc(itemLabel(it))}</span>`;
      return `<div class="q-head"><span class="q-type">${step.retry ? 'Try again' : esc(TYPE_LABEL[step.type])}</span>${tag}</div>`;
    }

    function show() {
      stop();
      bar.className = 'answer-bar';
      root.querySelector('#prog').style.width = `${(i / steps.length) * 100}%`;
      root.querySelector('#count').textContent = `${Math.min(i + 1, steps.length)} / ${steps.length}`;
      if (i >= steps.length) return finish();
      const step = steps[i];
      const it = step.item;
      const ex = it.ex?.fr ? `<div class="ex"><div class="ex-fr">${fr(it.ex.fr)} ${playBtn(it.ex.fr)}</div>${it.ex.en ? `<div class="ex-en">${esc(it.ex.en)}</div>` : ''}</div>` : '';

      if (step.type === 'intro') {
        stage.innerHTML = `${header(step)}
          <div class="q-card intro" ${it.fn ? `style="${hueStyle(FN_BY_ID.get(it.fn)?.hue ?? 0)}"` : ''}>
            <div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>
            <div class="q-en">${esc(it.en)} ${regBadge(it.reg)}</div>
            ${ex}
            ${statusOf(state,it.id) ? `<p class="note">${esc(statusOf(state,it.id))}</p>` : ''}
            ${it.note ? `<p class="note">${esc(it.note)}</p>` : ''}
            ${it.kind === 'upgrade' ? `<p class="note">Instead of <span class="strike">${fr(it.plain)}</span>. Refined: ${fr(it.refined[0])}</p>` : ''}
          </div>`;
        continueBtn('Got it');
        speak(it.fr);
        return;
      }

      if (['meaning', 'function', 'cloze'].includes(step.type)) {
        let prompt;
        if (step.type === 'meaning') prompt = `<div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>`;
        else if (step.type === 'function') prompt = `<p class="q-ask">In a conversation, what is this phrase doing?</p><div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>${it.ex ? `<p class="q-context">${fr(it.ex.fr)}</p>` : ''}`;
        else prompt = `<p class="q-ask">Which phrase completes the sentence?</p><div class="q-cloze">${fr(step.cloze.before)}<span class="blank">______</span>${fr(step.cloze.after)}</div><p class="muted">${esc(it.ex.en)}</p>`;
        stage.innerHTML = `${header(step)}<div class="q-card">${prompt}</div>
          <div class="options">${step.options.map((o, n) => `<button class="option" data-opt="${esc(o)}"><span class="key">${n + 1}</span>${step.type === 'meaning' || step.type === 'function' ? esc(o) : fr(o)}</button>`).join('')}</div>`;
        bar.innerHTML = '';
        if (step.type === 'meaning') speak(it.fr);
        return;
      }

      if (step.type === 'produce') {
        stage.innerHTML = `${header(step)}<div class="q-card">
            <p class="q-ask">How would you say this in French?</p>
            <div class="q-en big">${esc(it.en)}</div>
            ${it.fn ? `<p class="muted">Hint: a "${esc(FN_BY_ID.get(it.fn)?.name)}" move${it.reg ? `, ${esc(regLabel(it.reg))}` : ''}.</p>` : ''}
            <input class="typed" id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" lang="fr" placeholder="Type in French…">
            <p class="hint">Accents are optional.</p>
          </div>`;
        bar.innerHTML = `<button class="btn" data-act="dunno">I don't know</button><button class="btn primary" data-act="check">Check</button>`;
        stage.querySelector('#typed').focus();
        return;
      }

      if (step.type === 'speak' || step.type === 'upgrade') {
        const isUp = step.type === 'upgrade';
        stage.innerHTML = `${header(step)}<div class="q-card">
            ${isUp ? `<p class="q-ask">How would a native say this more naturally?</p><div class="q-fr plain">${fr(it.plain)}</div><p class="muted">${esc(it.en)}</p>` : `<p class="q-ask">Say it out loud in French, then check.</p><div class="q-en big">${esc(it.en)}</div>${it.fn ? `<p class="muted">A "${esc(FN_BY_ID.get(it.fn)?.name)}" move.</p>` : ''}`}
            <div class="say-zone">${canListen() ? `<button class="btn" data-act="mic">${icon('mic')}Speak</button>` : ''}<div class="heard" id="heard"></div></div>
            <div id="reveal" hidden>
              ${isUp ? `<div class="reveal-row">${regBadge('fam')} ${it.natural.map((t) => `<div class="q-fr">${fr(t)} ${playBtn(t)}</div>`).join('')}</div><div class="reveal-row">${regBadge('sout')} ${it.refined.map((t) => `<div class="q-fr small">${fr(t)} ${playBtn(t)}</div>`).join('')}</div>${it.note ? `<p class="note">${esc(it.note)}</p>` : ''}` : `<div class="q-fr">${fr(it.fr)} ${playBtn(it.fr)}</div>${ex}`}
            </div>
          </div>`;
        bar.innerHTML = `<button class="btn primary wide" data-act="reveal">Show answer</button>`;
      }
    }

    const regLabel = (r) => ({ fam: 'casual', cour: 'everyday', sout: 'formal' })[r] || '';

    function finish() {
      root.querySelector('#prog').style.width = '100%';
      root.querySelector('#count').textContent = '';
      const pct = total ? Math.round((right / total) * 100) : 100;
      stage.innerHTML = `<div class="center done">
        <div class="big-num">${pct}%</div>
        <h2>Session complete</h2>
        <p class="muted">${right} of ${plural(total, 'card')} right · +${xp} xp${dueCount() ? ` · ${plural(dueCount(), 'review')} still due` : ''}</p>
        <p>Now use what you practised: try today's moves in a conversation with the coach.</p>
      </div>`;
      bar.innerHTML = `<a class="btn" href="#/practice">Done</a><a class="btn primary" href="#/coach">${icon('coach')}Talk with the coach</a>`;
    }

    on(root, 'click', '.option', (el) => {
      const step = steps[i];
      if (stage.querySelector('.option.right, .option.wrong')) return;
      const ok = el.dataset.opt === step.answer;
      stage.querySelectorAll('.option').forEach((b) => {
        b.disabled = true;
        if (b.dataset.opt === step.answer) b.classList.add('right');
      });
      if (!ok) el.classList.add('wrong');
      record(step, ok ? 2 : 0);
      const extraHtml = step.type === 'function' ? `<p class="muted">${esc(FN_BY_ID.get(step.item.fn).what)}</p>` : '';
      feedback(ok, step, extraHtml);
    });

    const check = (giveUp = false) => {
      const step = steps[i];
      const input = stage.querySelector('#typed');
      if (!giveUp && !input.value.trim()) return input.focus();
      const res = giveUp ? 'wrong' : checkTyped(input.value, [step.answer]);
      input.disabled = true;
      input.classList.add(res === 'wrong' ? 'bad' : 'good');
      record(step, res === 'correct' ? 2 : res === 'typo' ? 1 : 0);
      feedback(res === 'correct' ? true : res === 'typo' ? 'typo' : false, step);
    };

    on(root, 'click', '[data-act]', (el) => {
      const act = el.dataset.act;
      const step = steps[i];
      if (act === 'next') next();
      else if (act === 'check') check();
      else if (act === 'dunno') check(true);
      else if (act === 'reveal') {
        stage.querySelector('#reveal').hidden = false;
        speak(step.type === 'upgrade' ? step.item.natural[0] : step.item.fr);
        bar.innerHTML = `<p class="muted grade-q">How did you do?</p><div class="grades">
          <button class="btn" data-grade="0">Missed it</button><button class="btn" data-grade="1">Hard</button><button class="btn" data-grade="2">Good</button><button class="btn" data-grade="3">Easy</button></div>`;
      } else if (act === 'mic') {
        const out = stage.querySelector('#heard');
        el.classList.add('recording');
        out.textContent = 'Listening…';
        const ctl = listen({
          continuous: false,
          onText: (t) => (out.textContent = t),
          onEnd: (t) => {
            el.classList.remove('recording');
            out.textContent = t ? `You said: "${t}"` : "Didn't catch that.";
          },
        });
        if (!ctl) el.classList.remove('recording');
      }
    });
    on(root, 'click', '[data-grade]', (el) => {
      record(steps[i], Number(el.dataset.grade));
      next();
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'typed') {
        e.preventDefault();
        if (!e.target.disabled) check();
      }
    });
    const onKey = (e) => {
      if (!document.body.contains(root)) return document.removeEventListener('keydown', onKey);
      if (e.target.tagName === 'INPUT') return;
      const n = Number(e.key);
      const opts = stage.querySelectorAll('.option:not([disabled])');
      if (n >= 1 && n <= opts.length) opts[n - 1].click();
    };
    document.addEventListener('keydown', onKey);
    show();
  };
  return { html, bind };
}

function stop() {
  window.speechSynthesis?.cancel();
}
