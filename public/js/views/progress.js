// #/progress: your streak calendar, when you'd be fluent at your current pace, and your
// next placement test (suggested, or a day you pick, or right now).

import { state, save, today } from '../store.js';
import { unsavedMinutes } from '../activity.js';
import {
  CEFR,
  CEFR_NAME,
  HOURS,
  TARGETS,
  forecast,
  pace,
  roughly,
  testPlan,
  streakMap,
  streaks,
  streakMilestones,
  heat,
  dayMinutes,
  addDays,
  parseDay,
  daysBetween,
  dayKey,
} from '../forecast.js';
import { esc, on, icon, sheet, toast, plural } from '../ui.js';

const monthYear = (key) => (key ? parseDay(key).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : '');
const longDay = (key) => parseDay(key).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (key) => parseDay(key).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
const mins = (m) => (m >= 90 ? `${Math.round((m / 60) * 10) / 10} h` : `${Math.round(m)} min`);
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} days ago` : `in ${n} days`);

function setPlan(patch) {
  state.plan = { testDate: null, testSetAt: 0, setAt: 0, target: 'C1', ...(state.plan || {}), ...patch, setAt: Date.now() };
  save();
}

// --- The forecast -------------------------------------------------------------------------------

function trackHtml(f) {
  const max = HOURS.C2 + 300;
  const at = (h) => `${Math.min(100, (h / max) * 100).toFixed(1)}%`;
  return `<div class="cefr-track" role="img" aria-label="Around ${f.level}, aiming for ${f.target}">
    <div class="cefr-fill" style="width:${at(f.hours)}"></div>
    ${CEFR.map((l) => `<span class="cefr-tick${l === f.target ? ' goal' : ''}${HOURS[l] <= f.hours ? ' done' : ''}" style="left:${at(HOURS[l])}"><b>${l}</b></span>`).join('')}
    <span class="cefr-you" style="left:${at(f.hours)}"><i></i>You</span>
  </div>`;
}

function forecastHtml(f, p) {
  const name = TARGETS[f.target];
  let title;
  let sub;
  if (f.reached) {
    title = `You're at ${f.target}: ${name.toLowerCase()}!`;
    sub = f.target === 'B2' ? 'Set your goal to C1 to see how long fluency takes.' : 'Keep going for C2, or keep it sharp with a few minutes a day.';
  } else if (!f.fluent?.date) {
    title = `${name} (${f.target}): practise a few days to see when`;
    sub = 'Your forecast is worked out from your pace over the last two weeks.';
  } else {
    title = `${name} (${f.target}) around <em>${esc(monthYear(f.fluent.date))}</em>`;
    sub = `That's ${roughly(f.fluent.days)} at ${mins(p.minutes)} a day, your average over the last ${plural(Math.min(14, p.days), 'day')}.`;
  }
  const where = f.measured
    ? `You're around ${f.level} (${CEFR_NAME[f.level].toLowerCase()}): your placement said ${f.placedLevel} on ${new Date(f.placedAt).toLocaleDateString('en', { day: 'numeric', month: 'short' })}${f.studiedHours >= 0.5 ? `, plus ${mins(f.studiedHours * 60)} of practice since` : ''}.`
    : `Around ${f.level}, from the level you picked. A placement test will make this much more accurate.`;
  return `<section class="hero hero-today forecast-hero">
    <span class="hero-label">If you keep this pace</span>
    <span class="hero-title">${title}</span>
    <span class="hero-sub">${sub}</span>
    ${trackHtml(f)}
    <span class="hero-sub small">${esc(where)}</span>
    ${f.milestones.length > 1 && f.milestones[0].date ? `<div class="fc-steps">${f.milestones.map((m) => `<span><b>${m.level}</b>${esc(monthYear(m.date))}</span>`).join('')}</div>` : ''}
  </section>`;
}

function whatIfHtml(target, minutes) {
  const f = forecast(state, today(), { minutesPerDay: minutes, target });
  const line = f.reached ? `You're already there. Keep it up!` : `You'd reach ${f.target} around <b>${esc(monthYear(f.fluent.date))}</b> (${roughly(f.fluent.days)}).`;
  const steps = f.milestones.filter((m) => m.level !== f.target).map((m) => `${m.level} around ${esc(monthYear(m.date))}`);
  return `${line}${steps.length ? `<br><span class="muted">${steps.join(' · ')}</span>` : ''}`;
}

// --- The calendar --------------------------------------------------------------------------------

function markersFor(todayKey) {
  const marks = {};
  const add = (key, m) => (marks[key] ||= []).push(m);
  const plan = testPlan(state, todayKey);
  add(plan.date, { kind: 'test', label: 'Test', text: plan.chosen ? 'Your placement test (the day you picked)' : `Suggested placement test. ${plan.reason}` });
  const f = forecast(state, todayKey);
  for (const m of f.milestones) if (m.date) add(m.date, { kind: 'lvl', label: m.level, text: `At your pace, you could reach ${m.level} around here.` });
  for (const m of streakMilestones(state, todayKey, 3)) add(m.date, { kind: 'fire', label: `${m.n}`, text: `Day ${m.n} of your streak, if you practise every day until then.` });
  return marks;
}

function calendarHtml(monthKey) {
  const todayKey = today();
  const first = parseDay(`${monthKey}-01`);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const start = addDays(dayKey(first), -lead);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((lead + daysInMonth) / 7);
  const smap = streakMap(state);
  const { current, todayDone } = streaks(state, todayKey);
  const marks = markersFor(todayKey);
  const goal = state.settings.goal || 30;
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const key = addDays(start, i);
    const xp = state.days?.[key] || 0;
    const s = smap[key];
    const col = i % 7;
    const cls = ['cal-day'];
    if (key.slice(0, 7) !== monthKey) cls.push('out');
    if (key === todayKey) cls.push('today');
    if (key > todayKey) cls.push('future');
    if (s) {
      cls.push('streak', `heat${heat(s.n)}`);
      if (s.start || col === 0) cls.push('run-start');
      if (s.end || col === 6) cls.push('run-end');
    }
    if (xp >= goal) cls.push('goal');
    if (key === todayKey && !todayDone && current > 0) cls.push('streak-next');
    const m = marks[key] || [];
    const label = [longDay(key), xp ? `${xp} XP` : '', s ? `day ${s.n} of a ${s.len}-day streak` : '', ...m.map((x) => x.text)].filter(Boolean).join(', ');
    cells.push(`<button type="button" class="${cls.join(' ')}" data-day="${key}" aria-label="${esc(label)}"><span class="cal-n">${parseDay(key).getDate()}</span>${m.length ? `<span class="cal-marks">${m.map((x) => `<i class="cal-mark ${x.kind}">${x.kind === 'fire' ? icon('flame') : ''}${esc(x.label)}</i>`).join('')}</span>` : ''}</button>`);
  }
  const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('');
  return `<div class="cal-head">
      <button class="icon-btn" data-cal="-1" aria-label="Previous month">${icon('back')}</button>
      <h3>${esc(monthYear(`${monthKey}-01`))}</h3>
      <button class="icon-btn" data-cal="1" aria-label="Next month">${icon('next')}</button>
    </div>
    <div class="cal-grid" role="grid"><div class="cal-week">${heads}</div>${cells.join('')}</div>`;
}

const legendHtml = () => `<div class="cal-legend">
  <span class="lg-heat"><i class="heat1"></i><i class="heat2"></i><i class="heat3"></i><i class="heat4"></i><i class="heat5"></i> streak: the longer, the hotter</span>
  <span><i class="lg-goal"></i>daily goal met</span>
  <span><i class="cal-mark test">Test</i>placement test</span>
  <span><i class="cal-mark lvl">B2</i>level forecast</span>
  <span><i class="cal-mark fire">${icon('flame')}7</i>streak milestone</span>
</div>`;

function streakBanner() {
  const t = today();
  const { current, best, todayDone } = streaks(state, t);
  if (todayDone) return `<p class="streak-line done">${icon('flame')}<span><b>${plural(current, 'day')}</b> in a row. Today's done: see you tomorrow for day ${current + 1}.</span></p>`;
  if (current) return `<p class="streak-line">${icon('flame')}<span><b>${plural(current, 'day')}</b> in a row. Practise today to make it ${current + 1}.</span></p>`;
  return `<p class="streak-line">${icon('flame')}<span>Practise today to start a streak${best ? ` (your best is ${plural(best, 'day')})` : ''}.</span></p>`;
}

// --- The next test ----------------------------------------------------------------------------------

function testHtml() {
  const t = today();
  const plan = testPlan(state, t);
  const n = daysBetween(t, plan.date);
  return `<section class="card test-card">
    <div class="card-head"><h3>${icon('target')} Next placement test</h3><span class="chip">${inDays(n)}</span></div>
    <p class="test-when"><strong>${esc(longDay(plan.date))}</strong></p>
    <p class="muted">${esc(plan.reason)}${plan.last ? ` Your last result: ${esc(plan.last.level)} on ${esc(shortDay(plan.last.date))}.` : ''}</p>
    <div class="row-actions">
      <a class="btn go" href="#/placement">${icon('go')}I'm ready: take it now</a>
      <label class="btn pick-day">${icon('pen')}Pick another day<input type="date" id="testDate" min="${t}" value="${plan.date}" class="sr-date"></label>
      ${plan.chosen ? `<button class="btn" data-act="suggested">Use the suggested day (${esc(shortDay(plan.suggested))})</button>` : ''}
    </div>
    <p class="hint">Or tap any day in the calendar. Tests are most useful two weeks or more apart${plan.last ? `, so from ${esc(shortDay(plan.earliestUseful))}` : ''}.</p>
  </section>`;
}

function statsHtml() {
  const days = state.days || {};
  const t = today();
  const total = Object.values(days).reduce((n, x) => n + (Number(x) || 0), 0);
  const month = Object.entries(days).filter(([k]) => k.slice(0, 7) === t.slice(0, 7)).reduce((n, [, x]) => n + (Number(x) || 0), 0);
  const { current, best } = streaks(state, t);
  const practised = Object.values(days).filter((x) => x > 0).length;
  const keys = new Set([...Object.keys(days), ...Object.keys(state.studyTime || {})]);
  const minutes = [...keys].reduce((n, k) => n + dayMinutes(state, k), 0) + unsavedMinutes();
  return `<section class="card stat-cards">
    <div><b>${total.toLocaleString()}</b><span>total XP</span></div>
    <div><b>${month.toLocaleString()}</b><span>XP this month</span></div>
    <div><b>${current}</b><span>day streak</span></div>
    <div><b>${best}</b><span>best streak</span></div>
    <div><b>${practised}</b><span>days practised</span></div>
    <div><b>${mins(minutes)}</b><span>studied</span></div>
  </section>`;
}

// --- Page ---------------------------------------------------------------------------------------------

export function renderProgress() {
  const t = today();
  const p = pace(state, t);
  const f = forecast(state, t);
  const target = f.target;
  const start = Math.max(5, Math.min(120, Math.round((p.minutes || 20) / 5) * 5));
  const html = `
  <a href="#/" class="back">${icon('back')}Today</a>
  <header class="page-head">
    <h1>Your progress</h1>
    <p class="lede">Every day you show up counts.</p>
  </header>
  ${forecastHtml(f, p)}
  <section class="card cal-card">
    ${streakBanner()}
    <div id="cal">${calendarHtml(t.slice(0, 7))}</div>
    ${legendHtml()}
  </section>
  <div id="test">${testHtml()}</div>
  <section class="card what-if">
    <div class="card-head"><h3>What if…</h3>
      <div class="seg seg-2" role="radiogroup" aria-label="Your goal">${Object.entries(TARGETS).map(([l, n]) => `<label><input type="radio" name="target" value="${l}"${l === target ? ' checked' : ''}><span>${n} · ${l}</span></label>`).join('')}</div>
    </div>
    <label class="wi-range"><span>If I practised <b id="wiMin">${start}</b> min a day</span><input type="range" id="wi" min="5" max="120" step="5" value="${start}"></label>
    <p id="wiOut">${whatIfHtml(target, start)}</p>
    <p class="hint">Rough estimates, from typical study hours for each level of French. Speaking with people (friends, the coach) and listening outside the app all help too.</p>
  </section>
  ${statsHtml()}`;

  const bind = (root) => {
    let month = t.slice(0, 7);
    const cal = root.querySelector('#cal');
    const wi = root.querySelector('#wi');
    const refreshTest = () => (root.querySelector('#test').innerHTML = testHtml());
    const refreshCal = () => (cal.innerHTML = calendarHtml(month));

    on(root, 'click', '[data-cal]', (el) => {
      const d = parseDay(`${month}-01`);
      d.setMonth(d.getMonth() + Number(el.dataset.cal));
      month = dayKey(d).slice(0, 7);
      refreshCal();
    });

    const pickTestDay = (key) => {
      setPlan({ testDate: key, testSetAt: Date.now() });
      refreshTest();
      refreshCal();
      toast(`Placement test set for ${shortDay(key)}.`);
    };

    on(root, 'click', '.cal-day', (el) => {
      const key = el.dataset.day;
      const now = today();
      const xp = state.days?.[key] || 0;
      const s = streakMap(state)[key];
      const m = markersFor(now)[key] || [];
      const past = key < now;
      const facts = past || key === now
        ? xp
          ? `<p><b>${xp} XP</b> · ${mins(dayMinutes(state, key) + (key === now ? unsavedMinutes() : 0))}${s ? ` · day ${s.n} of a ${s.len}-day streak` : ''}${xp >= (state.settings.goal || 30) ? ' · daily goal met' : ''}</p>`
          : `<p class="muted">${key === now ? 'Nothing yet today.' : 'No practice this day.'}</p>`
        : '';
      sheet(`<h3>${esc(longDay(key))}</h3>${facts}${m.map((x) => `<p class="cal-note"><i class="cal-mark ${x.kind}">${x.kind === 'fire' ? icon('flame') : ''}${esc(x.label)}</i>${esc(x.text)}</p>`).join('')}
        ${!past ? `<div class="row-actions">${key === now ? `<a class="btn go" href="#/placement" data-close>${icon('go')}Take the test now</a>` : ''}<button class="btn${key === now ? '' : ' primary'}" data-pick>${icon('target')}Test on this day</button></div>` : ''}`, {
        onMount: (sh, close) =>
          sh.querySelector('[data-pick]')?.addEventListener('click', () => {
            pickTestDay(key);
            close();
          }),
      });
    });

    root.addEventListener('change', (e) => {
      if (e.target.id === 'testDate' && e.target.value) {
        const key = e.target.value < today() ? today() : e.target.value;
        pickTestDay(key);
      }
      if (e.target.name === 'target') {
        setPlan({ target: e.target.value });
        root.querySelector('#wiOut').innerHTML = whatIfHtml(e.target.value, Number(wi.value));
        const hero = root.querySelector('.forecast-hero');
        hero.outerHTML = forecastHtml(forecast(state, today()), pace(state, today()));
        refreshCal();
        refreshTest();
      }
    });
    // The date field is hidden inside its button: open the browser's date picker from it.
    on(root, 'click', '.pick-day', (el, e) => {
      const input = el.querySelector('input');
      if (e.target === input) return;
      e.preventDefault();
      try {
        input.showPicker();
      } catch {
        input.focus();
      }
    });
    on(root, 'click', '[data-act="suggested"]', () => {
      setPlan({ testDate: null, testSetAt: Date.now() });
      refreshTest();
      refreshCal();
    });
    wi.addEventListener('input', () => {
      root.querySelector('#wiMin').textContent = wi.value;
      root.querySelector('#wiOut').innerHTML = whatIfHtml(root.querySelector('[name="target"]:checked')?.value || target, Number(wi.value));
    });
  };
  return { html, bind };
}

// A one-line summary for the Today screen.
export function forecastLine() {
  const t = today();
  const f = forecast(state, t);
  const plan = testPlan(state, t);
  const n = daysBetween(t, plan.date);
  const head = f.reached ? `You're at ${f.target}` : f.fluent?.date ? `${TARGETS[f.target]} around ${monthYear(f.fluent.date)}` : 'See when you’ll be fluent';
  const sub = n <= 0 ? 'Placement test: today' : `Next placement test ${inDays(n)}`;
  return { head, sub };
}
