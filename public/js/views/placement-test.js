// The placement test that needs no AI (logic: ../placement-test.js). Pick how long you have,
// answer questions that adapt to you, and get a level plus the questions you missed.

import { state, save, addChatXp } from '../store.js';
import { seedFromPlacement } from '../knowledge.js';
import { placementFinishXp } from '../xp.js';
import { createTest, LEVELS, SKILLS, MINUTES, plannedQuestions } from '../placement-test.js';
import { esc, frPlain, on, icon, plural } from '../ui.js';

const NAME = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced' };
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function renderPlacementTest() {
  const html = `
  <a href="#/placement" class="back">${icon('back')}Placement</a>
  <header class="page-head">
    <p class="eyebrow">Placement test · no AI needed</p>
    <h1>Find your level<br>in the time you have.</h1>
    <p class="lede">Questions on vocabulary, grammar and reading that adapt to you: right answers lead to harder ones, wrong answers to easier ones, so a short test still lands close. Nothing is sent anywhere, and it works offline.</p>
  </header>
  <form class="card setup" id="ptSetup">
    <fieldset class="seg-field"><legend>How long do you want to spend?</legend>
      <div class="seg">${MINUTES.map((m) => `<label><input type="radio" name="minutes" value="${m}"${m === 5 ? ' checked' : ''}><span>${m} min</span></label>`).join('')}</div>
    </fieldset>
    <p class="muted" id="ptPlan"></p>
    <div class="setup-go"><button class="btn go big" type="submit">${icon('go')}Start the test</button><span class="muted">The clock starts now. If time runs out we place you on what you've answered.</span></div>
  </form>`;
  const bind = (root) => {
    const form = root.querySelector('#ptSetup');
    const plan = () => {
      const m = Number(new FormData(form).get('minutes'));
      root.querySelector('#ptPlan').textContent = `About ${plural(plannedQuestions(m), 'question')}. Longer gives a more exact result.`;
    };
    form.addEventListener('change', plan);
    plan();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      run(root.querySelector('.page') || root, Number(new FormData(form).get('minutes')));
    });
  };
  return { html, bind };
}

function run(root, minutes) {
  const test = createTest({ minutes });
  const total = minutes * 60;
  const started = Date.now();
  let ended = false;
  const left = () => total - Math.floor((Date.now() - started) / 1000);
  root.innerHTML = `
    <div class="pt-top"><span class="mono" id="ptCount"></span><span class="pt-time mono" id="ptTime">${clock(total)}</span></div>
    <div class="pt-bar"><i id="ptBar"></i></div>
    <div id="ptQ"></div>`;
  const q = root.querySelector('#ptQ');
  let shownAt = Date.now();

  const show = () => {
    const item = test.next();
    if (!item) return finish();
    shownAt = Date.now();
    root.querySelector('#ptCount').textContent = `Question ${test.answers.length + 1} of ~${test.planned}`;
    root.querySelector('#ptBar').style.width = `${test.progress() * 100}%`;
    q.innerHTML = `<section class="card pt-card">
      ${item.passage ? `<blockquote class="pt-passage" lang="fr">${frPlain(item.passage)}</blockquote>` : ''}
      <h2 class="pt-q" lang="fr">${frPlain(item.q)}</h2>
      <p class="muted">${esc(item.hint)}</p>
      <div class="pt-opts">${item.order.map((o, i) => `<button type="button" class="pt-opt" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o.text)}</span></button>`).join('')}</div>
      <button type="button" class="link pt-skip" data-i="-1">I don’t know</button>
    </section>`;
    q.querySelector('.pt-opt')?.focus();
  };
  const pick = (i) => {
    if (ended || !test.current) return;
    test.answer(i < 0 ? null : i, Date.now() - shownAt);
    show();
  };
  on(root, 'click', '[data-i]', (el) => pick(Number(el.dataset.i)));
  const keys = (e) => {
    if (!root.isConnected) return document.removeEventListener('keydown', keys);
    const n = Number(e.key);
    if (n >= 1 && n <= 4) pick(n - 1);
  };
  document.addEventListener('keydown', keys);

  const tick = setInterval(() => {
    if (!root.isConnected || ended) return clearInterval(tick);
    const s = left();
    root.querySelector('#ptTime').textContent = clock(s);
    if (s <= 0) finish();
  }, 1000);

  function finish() {
    if (ended) return;
    ended = true;
    clearInterval(tick);
    document.removeEventListener('keydown', keys);
    if (!test.enough()) {
      root.innerHTML = `<div class="card"><h2>Not enough answers to place you</h2><p class="muted">Answer at least 6 questions. Try again with a little more time.</p><a class="btn go" href="#/placement/test">Try again</a></div>`;
      return;
    }
    const elapsed = Math.min(total, Math.floor((Date.now() - started) / 1000));
    const xp = placementFinishXp(elapsed, minutes);
    const session = { id: `pl.${Date.now().toString(36)}`, at: Date.now(), kind: 'test', topic: 'Placement test', minutes, native: '', elapsed, messages: [], report: test.report(), xp };
    state.placements = [session, ...(state.placements || [])].slice(0, 12);
    state.settings.level = session.report.level;
    seedFromPlacement(session.report.level);
    addChatXp(xp);
    save();
    location.hash = `#/placement/${session.id}`;
  }
  show();
}

export function renderTestReport(p) {
  const r = p.report;
  const at = LEVELS.indexOf(r.level);
  const shift = { low: 0.2, mid: 0.5, high: 0.8 }[r.band] ?? 0.5;
  const pct = Math.round((r.correct / Math.max(1, r.answered)) * 100);
  const html = `
  <a href="#/placement" class="back">${icon('back')}Placement</a>
  <section class="pl-result">
    <div class="pl-level">
      <span class="eyebrow on-stage">Your level · ${esc(r.confidence)} confidence</span>
      <div class="pl-big">${esc(r.level)}</div>
      <div class="pl-name">${esc(NAME[r.level] || '')}${r.atCeiling ? ' or above' : r.band === 'high' && LEVELS[at + 1] ? ', close to ' + esc(LEVELS[at + 1]) : r.band === 'low' ? ', early stage' : ''}</div>
      <div class="cefr-scale" aria-hidden="true">${LEVELS.map((l) => `<span class="${l === r.level ? 'on' : ''}">${l}</span>`).join('')}<i style="left:${((at + shift) / LEVELS.length) * 100}%"></i></div>
    </div>
    <div class="pl-meta">
      <p class="lede">You answered ${r.correct} of ${r.answered} correctly (${pct}%) in ${clock(p.elapsed)}.${r.confidence === 'low' ? ' That’s a rough placement: a longer test would be more exact.' : ''}</p>
      <p class="mono muted">+${p.xp} xp · ${p.minutes} min test · no AI used</p>
      <p class="note">Your coach and chat partners now speak to you at <strong>${esc(r.level)}</strong>. You can change this in Settings.</p>
    </div>
  </section>
  ${
    Object.keys(r.skills).length
      ? `<h2 class="section-title">Skill by skill</h2><div class="skills">${Object.entries(r.skills)
          .map(([k, s]) => `<div class="skill"><div class="skill-top"><strong>${SKILLS[k]}</strong><span class="pill">${esc(s.level)}</span></div><div class="skill-bar"><i style="width:${((LEVELS.indexOf(s.level) + 1) / LEVELS.length) * 100}%"></i></div><p>${s.correct} of ${s.answered} right. ${esc(r.notes[k][k === r.strongest ? 1 : 0])}</p></div>`)
          .join('')}</div>`
      : ''
  }
  ${
    r.missed.length
      ? `<h2 class="section-title">Questions to review</h2><ul class="chunks">${r.missed
          .map((m) => `<li><div>${m.passage ? `<span class="muted" lang="fr">${frPlain(m.passage)}</span>` : ''}<span lang="fr"><strong>${frPlain(m.q)}</strong></span><span>${m.picked ? `You chose “${esc(m.picked)}”. ` : 'You skipped it. '}Answer: <strong>${esc(m.right)}</strong> <small>(${esc(m.level)})</small></span></div></li>`)
          .join('')}</ul>`
      : '<div class="card"><p>You didn’t miss a single question.</p></div>'
  }
  <div class="card next-step"><div class="row-actions"><a class="btn go" href="#/sprint">${icon('go')}Start today's Sprint</a><a class="btn" href="#/placement/test">Take it again</a></div></div>`;
  return { html };
}
