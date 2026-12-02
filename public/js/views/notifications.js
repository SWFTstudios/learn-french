// Settings → Notifications: asks permission before Parlons emails anything optional, then lets
// the learner pick which kinds. Needs an account (the address is the one they signed up with).

import { esc, icon } from '../ui.js';
import { account, loadNotify, saveNotify, ApiError } from '../account.js';

const KINDS = [
  ['friendMessages', 'Messages from friends', 'An email when a friend writes to you and you haven’t opened Parlons for a while.'],
  ['practiceReminders', 'Practice reminders', 'A nudge to keep your streak going. At most one a day.'],
];

const ERR = {
  'consent-required': 'Allow emails first to turn this on.',
  'update-pending': 'Notification settings are being set up. Try again in a few minutes.',
  network: 'You’re offline. Connect to the internet to change this.',
};

export const notificationsHtml = () =>
  account.user
    ? `<section class="card notify" id="notifyCard"><h3>${icon('bell')}Notifications</h3><p class="muted">Loading…</p></section>`
    : `<section class="card notify"><h3>${icon('bell')}Notifications</h3><p class="muted">Create an account to choose which emails Parlons may send you.</p></section>`;

function draw(el, p, { asking = false, error = '' } = {}) {
  el.innerHTML = `<h3>${icon('bell')}Notifications</h3>
    ${asking ? `<div class="nt-consent" role="alertdialog" aria-labelledby="ntc">
        <p id="ntc"><strong>Allow Parlons to email you?</strong> We’ll only send what you switch on below, to ${esc(account.user.email)}. Each email will say how to turn it off, and you can take this back here any time. Sign-in codes and invites you send aren’t affected.</p>
        <div class="row-actions"><button type="button" class="btn primary" data-nt="allow">Allow emails</button><button type="button" class="btn" data-nt="decline">Not now</button></div>
      </div>` : ''}
    ${KINDS.map(([k, title, sub]) => `<label class="nt-row"><span><strong>${title}</strong><small>${sub}</small></span><input type="checkbox" data-kind="${k}" ${p[k] ? 'checked' : ''}></label>`).join('')}
    ${p.emailConsent ? '<p class="muted"><button type="button" class="link" data-nt="revoke">Stop all optional emails</button></p>' : '<p class="muted">Parlons won’t email you anything optional until you allow it.</p>'}
    <p class="form-error" role="alert">${esc(error)}</p>`;
}

export async function mountNotifications(el) {
  if (!el) return;
  let prefs;
  let pending = null; // what the learner switched on before allowing emails
  const show = (opts) => draw(el, prefs, { asking: !!pending, ...opts });
  const update = async (body) => {
    try {
      prefs = await saveNotify(body);
      show();
    } catch (err) {
      show({ error: ERR[err instanceof ApiError ? err.code : ''] || 'Couldn’t save that. Please try again.' });
    }
  };
  try {
    prefs = await loadNotify();
  } catch (err) {
    el.innerHTML = `<h3>${icon('bell')}Notifications</h3><p class="form-error">${esc(ERR[err.code] || 'Couldn’t load your notification settings.')}</p>`;
    return;
  }
  show();
  el.addEventListener('change', (e) => {
    const kind = e.target.dataset.kind;
    if (!kind) return;
    if (e.target.checked && !prefs.emailConsent) {
      pending = { [kind]: true };
      return show();
    }
    update({ [kind]: e.target.checked });
  });
  el.addEventListener('click', (e) => {
    const act = e.target.closest('[data-nt]')?.dataset.nt;
    if (act === 'allow') {
      const body = pending;
      pending = null;
      update({ emailConsent: true, ...body });
    }
    if (act === 'decline') {
      pending = null;
      show();
    }
    if (act === 'revoke') update({ emailConsent: false });
  });
}
