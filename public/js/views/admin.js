// #/admin/reports: the owner's inbox of issue reports and suggestions. Only accounts listed in
// ADMIN_EMAILS can load it (the API checks; this page just says so to anyone else). Each report
// opens in a sheet with its screenshot, the details sent with it, and its status.

import { account, onAccount } from '../account.js';
import { esc, icon, sheet, toast } from '../ui.js';

export const STATUSES = [
  ['new', 'New'],
  ['fixing', 'Fixing'],
  ['done', 'Done'],
  ['wontfix', 'Won’t fix'],
];
const STATUS_NAME = Object.fromEntries(STATUSES);
const KIND_NAME = { bug: 'Bug', idea: 'Suggestion' };

export const isAdminAccount = () => account.entitlement?.state === 'admin';

const when = (ts) => {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en', { day: 'numeric', month: 'short' });
};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'connection'), { code: data.error, status: res.status });
  return data;
}

const rowHtml = (r) => `<button type="button" class="list-row report-row" data-id="${esc(r.id)}">
    ${r.shot ? `<img class="report-thumb" src="${esc(r.shot)}" alt="" loading="lazy">` : `<span class="report-thumb none">${icon(r.kind === 'idea' ? 'sparkle' : 'info')}</span>`}
    <div><strong>${esc(r.note || '(screenshot only)')}</strong><span>${KIND_NAME[r.kind] || r.kind} · ${esc(r.email || 'Signed out')} · ${when(r.createdAt)}</span></div>
    ${icon('next', 'chev')}
  </button>`;

function detailHtml(r) {
  const d = r.device || {};
  const facts = [
    ['From', r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : 'Signed out'],
    ['Sent', esc(new Date(r.createdAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }))],
    ['Screen', r.screen ? `<a href="#${esc(r.screen)}">#${esc(r.screen)}</a>` : '—'],
    ['App', esc(r.appVersion || '—')],
    ['Device', esc([d.platform, d.viewport, d.dpr ? `${d.dpr}x` : '', d.standalone ? 'installed app' : '', d.theme, d.lang, d.tz, d.online === false ? 'offline' : ''].filter(Boolean).join(' · ') || '—')],
    ['Browser', esc(d.ua || '—')],
  ];
  const c = r.context || {};
  return `<p class="eyebrow">${KIND_NAME[r.kind] || esc(r.kind)}</p>
    <h3 class="report-note">${esc(r.note || '(screenshot only)')}</h3>
    ${r.shot ? `<a href="${esc(r.shot)}" target="_blank" rel="noopener" class="report-full"><img src="${esc(r.shot)}" alt="Screenshot sent with the report"></a>` : ''}
    ${c.messageText ? `<blockquote class="report-quote" lang="fr">${esc(c.messageText)}</blockquote><p class="hint">${c.mine ? 'Their own message' : 'A message they received'}${c.selection ? ` · highlighted “${esc(c.selection)}”` : ''}${c.roomId ? ` · room ${esc(c.roomId)}` : ''}</p>` : ''}
    <dl class="report-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <form class="settings" id="triage">
      <div class="seg seg-4 report-status" role="radiogroup" aria-label="Status">${STATUSES.map(([k, n]) => `<label><input type="radio" name="status" value="${k}"${r.status === k ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>
      <label>Team note<textarea name="adminNote" rows="2" maxlength="2000" placeholder="What we found, what we did…">${esc(r.adminNote)}</textarea></label>
      <button class="btn primary wide" type="submit">Save</button>
    </form>`;
}

export function renderAdmin(section, query) {
  const html = `<a href="#/account" class="back">${icon('back')}You</a>
  <header class="page-head"><h1>Reports</h1><p class="lede">Bugs and ideas sent from the app.</p></header>
  <div id="reports"></div>`;

  const bind = (root) => {
    const host = root.querySelector('#reports');
    const v = { status: 'new', list: [], counts: {}, error: '', loading: true };

    const paint = () => {
      if (!account.user) return void (host.innerHTML = `<section class="card"><p>Log in with the team account to see reports.</p><a class="btn" href="#/account">Log in</a></section>`);
      if (!isAdminAccount()) return void (host.innerHTML = `<section class="card"><p>This page is for the Parlons team.</p></section>`);
      const tabs = `<div class="chip-row report-tabs" role="tablist">${[...STATUSES, ['all', 'All']].map(([k, n]) => `<button type="button" role="tab" class="chip${v.status === k ? ' on' : ''}" data-status="${k}" aria-selected="${v.status === k}">${n}${k !== 'all' && v.counts[k] ? ` <b>${v.counts[k]}</b>` : ''}</button>`).join('')}</div>`;
      const body = v.error
        ? `<div class="banner">${esc(v.error)}</div>`
        : v.loading
          ? '<p class="muted">Loading…</p>'
          : v.list.length
            ? `<div class="list">${v.list.map(rowHtml).join('')}</div>`
            : `<section class="card empty"><p class="muted">${v.status === 'new' ? 'Nothing new. All caught up.' : 'No reports here.'}</p></section>`;
      host.innerHTML = tabs + body;
    };

    const load = async () => {
      if (!isAdminAccount()) return paint();
      v.loading = true;
      paint();
      try {
        const data = await api(`/api/reports${v.status === 'all' ? '' : `?status=${v.status}`}`);
        v.list = data.reports;
        v.counts = data.counts;
        v.error = '';
      } catch (err) {
        v.error = err.code === 'update-pending' ? 'Reports switch on once the database update is applied.' : 'Couldn’t load reports. Pull to refresh or try again.';
      }
      v.loading = false;
      paint();
    };

    const openReport = (r) =>
      sheet(detailHtml(r), {
        onMount: (el, close) =>
          el.querySelector('#triage').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = new FormData(e.target);
            try {
              const { report } = await api(`/api/reports/${encodeURIComponent(r.id)}`, { method: 'PATCH', body: { status: f.get('status'), adminNote: String(f.get('adminNote') || '') } });
              Object.assign(r, report);
              close();
              toast(`Marked ${STATUS_NAME[report.status].toLowerCase()}.`);
              load();
            } catch {
              toast('Couldn’t save. Try again.');
            }
          }),
      });

    host.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-status]');
      if (tab) {
        v.status = tab.dataset.status;
        return load();
      }
      const row = e.target.closest('.report-row');
      if (row) openReport(v.list.find((r) => r.id === row.dataset.id));
    });

    // From the email: #/admin/reports?id=… opens that report.
    const wanted = query?.get('id');
    load().then(async () => {
      if (!wanted) return;
      let r = v.list.find((x) => x.id === wanted);
      if (!r) {
        try {
          r = (await api('/api/reports')).reports.find((x) => x.id === wanted);
        } catch {}
      }
      if (r && host.isConnected) openReport(r);
    });
    const off = onAccount(() => (host.isConnected ? load() : off()));
  };
  return { html, bind };
}
