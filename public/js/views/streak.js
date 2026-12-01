// The streak calendar: tap the flame (top bar, Today) to see which days you practised,
// month by month, with your current and best streak.

import { state, streak, today } from '../store.js';
import { esc, icon, sheet, plural } from '../ui.js';

const DAY = 86_400_000;
const keyOf = (y, m, d) => today(new Date(y, m, d, 12));

// The longest run of consecutive practice days ever (dates are 'YYYY-MM-DD').
export function bestStreak(days = state.days) {
  const dates = Object.keys(days || {}).filter((k) => days[k] > 0).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of dates) {
    const t = Date.parse(k + 'T12:00:00Z');
    run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

// One month as weeks of cells, Monday first: { key, day, xp, future, today } or null padding.
export function monthGrid(year, month, days = state.days, now = new Date()) {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const todayKey = today(now);
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= count; d++) {
    const key = keyOf(year, month, d);
    cells.push({ key, day: d, xp: days?.[key] || 0, future: key > todayKey, today: key === todayKey });
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

function monthHtml(year, month) {
  const goal = state.settings.goal || 30;
  const cells = monthGrid(year, month);
  const real = cells.filter(Boolean);
  const active = real.filter((c) => c.xp > 0);
  const xp = active.reduce((n, c) => n + c.xp, 0);
  const name = new Date(year, month, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' });
  const now = new Date();
  const isThisMonth = year === now.getFullYear() && month === now.getMonth();
  const firstEver = Object.keys(state.days || {}).sort()[0];
  const canBack = firstEver && keyOf(year, month, 1) > firstEver.slice(0, 8) + '01';
  return `
    <div class="cal-head">
      <button type="button" class="icon-btn" data-cal="-1" aria-label="Previous month"${canBack ? '' : ' disabled'}>${icon('back')}</button>
      <h3 aria-live="polite">${esc(name)}</h3>
      <button type="button" class="icon-btn" data-cal="1" aria-label="Next month"${isThisMonth ? ' disabled' : ''}>${icon('next')}</button>
    </div>
    <div class="cal-grid" role="grid" aria-label="${esc(name)}">
      ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="cal-dow" aria-hidden="true">${d}</span>`).join('')}
      ${cells
        .map((c) => {
          if (!c) return '<span class="cal-pad"></span>';
          const cls = ['cal-day', c.xp >= goal ? 'goal' : c.xp > 0 ? 'some' : '', c.today ? 'today' : '', c.future ? 'future' : ''].filter(Boolean).join(' ');
          const label = `${new Date(c.key + 'T12:00:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}: ${c.future ? 'not yet' : c.xp ? `${c.xp} XP${c.xp >= goal ? ', goal met' : ''}` : 'no practice'}`;
          return `<span class="${cls}" role="gridcell" aria-label="${esc(label)}" title="${esc(label)}">${c.xp >= goal ? icon('flame') : ''}<b>${c.day}</b></span>`;
        })
        .join('')}
    </div>
    <p class="cal-sum">${active.length ? `${plural(active.length, 'day')} practised · ${xp} XP this month` : isThisMonth ? 'No practice yet this month. Today is a good day to start.' : 'No practice this month.'}</p>`;
}

export function openStreakCalendar() {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth();
  const cur = streak();
  const best = Math.max(bestStreak(), cur);
  const doneToday = (state.days[today()] || 0) > 0;
  sheet(
    `<section class="cal" aria-label="Your streak">
      <div class="cal-top">
        <span class="cal-flame${doneToday ? ' lit' : ''}">${icon('flame')}</span>
        <div><p class="cal-n">${plural(cur, 'day')}</p><p class="muted">${cur ? (doneToday ? 'You practised today. See you tomorrow.' : 'Practise today to keep it going.') : 'Practise today to start a streak.'}</p></div>
      </div>
      <div class="cal-stats">
        <span><b>${cur}</b>current</span>
        <span><b>${best}</b>best</span>
        <span><b>${Object.values(state.days || {}).filter((x) => x > 0).length}</b>days in all</span>
      </div>
      <div class="cal-month">${monthHtml(y, m)}</div>
      <p class="cal-key"><span><i class="cal-dot goal"></i>Daily goal met</span><span><i class="cal-dot some"></i>Practised</span><span><i class="cal-dot today"></i>Today</span></p>
    </section>`,
    {
      onMount: (el) => {
        el.classList.add('sheet-cal');
        const month = el.querySelector('.cal-month');
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-cal]');
          if (!b || b.disabled) return;
          m += Number(b.dataset.cal);
          if (m < 0) (m = 11), (y -= 1);
          if (m > 11) (m = 0), (y += 1);
          month.innerHTML = monthHtml(y, m);
          month.querySelector(`[data-cal="${b.dataset.cal}"]:not([disabled])`)?.focus();
        });
      },
    },
  );
}
