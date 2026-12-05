// "Report an issue": a learner tells us about a bug or an idea, with a screenshot of the screen
// they were on (taken for them, or one they attach) and the details we'd otherwise have to ask
// for: the screen, the app version, the device and, from a chat, the message it's about.
//
// Opened from You → "Report an issue", by holding a chat message, or from the "Report" button that
// sits beside "Look up" when you highlight words in a chat message. Sent to POST /api/reports.

import { account } from './account.js';
import { shrink } from './photos.js';
import { esc, icon, sheet, toast } from './ui.js';

const LONG_PRESS = 550; // ms held still on a chat message
const MOVE_SLOP = 10; // px a finger may drift during that
const NOTE_MAX = 2000;
const SHOT_SIDE = 1600; // an attached picture is shrunk to fit this

// --- What we send along ----------------------------------------------------------------------

// The service worker's cache name changes with every release (e.g. "parlons-v37-reports").
export async function appVersion() {
  try {
    const keys = (await globalThis.caches?.keys?.()) || [];
    return keys.filter((k) => k.startsWith('parlons-')).sort().at(-1) || 'web';
  } catch {
    return 'web';
  }
}

export function deviceInfo() {
  const nav = globalThis.navigator || {};
  return {
    ua: String(nav.userAgent || '').slice(0, 300),
    platform: nav.userAgentData?.platform || nav.platform || '',
    viewport: `${globalThis.innerWidth}×${globalThis.innerHeight}`,
    screen: globalThis.screen ? `${screen.width}×${screen.height}` : '',
    dpr: globalThis.devicePixelRatio || 1,
    theme: document.documentElement.dataset.theme || (matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark (auto)' : 'light (auto)'),
    lang: nav.language || '',
    online: nav.onLine !== false,
    standalone: !!matchMedia?.('(display-mode: standalone)').matches,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  };
}

export const currentScreen = () => (location.hash.replace(/^#/, '') || '/').slice(0, 200);

// The chat message a report is about: its id, its words (without the tip or XP badge around them)
// and whose it was. `selection` is what they highlighted, if they came from "Report" beside "Look up".
export function messageContext(msgEl, selection = '') {
  const bubble = msgEl?.querySelector('.bubble');
  if (!bubble) return null;
  const copy = bubble.cloneNode(true);
  copy.querySelectorAll('.tip-panel, .xp-chip, .msg-tools, button, .sr-only').forEach((n) => n.remove());
  const text = (copy.textContent || '').replace(/\s+/g, ' ').trim();
  const room = /^\/(friends|coach\/chat|chat\/chat)\/([^/?]+)/.exec(currentScreen());
  return {
    where: 'chat',
    messageId: msgEl.dataset.id || '',
    messageText: text.slice(0, 1000),
    mine: msgEl.classList.contains('b'),
    ...(room ? { roomId: decodeURIComponent(room[2]) } : {}),
    ...(selection ? { selection: selection.slice(0, 200) } : {}),
  };
}

// --- The screenshot --------------------------------------------------------------------------

// What's on screen right now, as a JPEG data: URL (or null if the browser can't). Overlays that
// belong to reporting itself are left out. The page is drawn from the DOM, so nothing is asked of
// the learner (no screen-share prompt).
export async function captureScreen({ timeout = 5000 } = {}) {
  try {
    const { domToJpeg } = await import('../vendor/modern-screenshot.js');
    const w = innerWidth;
    const h = innerHeight;
    const scale = Math.min(devicePixelRatio || 1, 2, 1440 / w);
    const skip = (n) => !(n.classList && (n.classList.contains('sheet-wrap') || n.classList.contains('sel-lookup') || n.classList.contains('sel-report') || n.id === 'toast'));
    const shot = domToJpeg(document.body, {
      width: w,
      height: h,
      scale,
      quality: 0.78,
      backgroundColor: getComputedStyle(document.body).backgroundColor || '#fff',
      filter: skip,
      // Show the part of the page that's scrolled into view; fixed bars stay where they are.
      style: { marginTop: `${-scrollY}px`, height: 'auto', minHeight: `${h + scrollY}px` },
      timeout: timeout - 500,
    });
    return await Promise.race([shot, new Promise((r) => setTimeout(() => r(null), timeout))]);
  } catch (err) {
    console.warn('screenshot failed', err);
    return null;
  }
}

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// --- The sheet -------------------------------------------------------------------------------

const ERRORS = {
  'report-limit': 'You’ve sent a lot of reports today. Thank you! Please try again tomorrow.',
  'update-pending': 'Reports are switching on in the next few minutes. Please try again shortly.',
  'screenshot-too-big': 'That picture is too big. Try another, or send without it.',
  'bad-screenshot': 'That picture couldn’t be read. Try another, or send without it.',
  'empty-report': 'Add a few words about what happened.',
  network: 'You’re offline. Try again when you’re back online.',
};

function formHtml(v) {
  const ctx = v.context?.messageText;
  return `<h3>${v.context ? 'Report this message' : 'Report an issue'}</h3>
  <p class="muted">Tell us what went wrong, or what would make Parlons better. We read every one.</p>
  <form id="reportForm" class="settings report-form" novalidate>
    <div class="seg seg-2" role="radiogroup" aria-label="Kind of report">
      <label><input type="radio" name="kind" value="bug"${v.kind === 'bug' ? ' checked' : ''}><span>Something’s wrong</span></label>
      <label><input type="radio" name="kind" value="idea"${v.kind === 'idea' ? ' checked' : ''}><span>A suggestion</span></label>
    </div>
    ${ctx ? `<blockquote class="report-quote" lang="fr">${esc(ctx.length > 160 ? `${ctx.slice(0, 158)}…` : ctx)}</blockquote>` : ''}
    <label>${v.kind === 'idea' ? 'Your idea' : 'What happened?'}<textarea name="note" rows="4" maxlength="${NOTE_MAX}" placeholder="${v.kind === 'idea' ? 'It would be great if…' : 'I tapped… and expected…'}">${esc(v.note)}</textarea></label>
    <div class="report-shot" data-shot>${shotHtml(v)}</div>
    <p class="hint">We also send the screen you were on, the app version and your kind of device${ctx ? ', and this message' : ''}.${account.user ? ' We may reply by email.' : ''}</p>
    <p class="form-error" role="alert"></p>
    <button class="btn primary big wide" type="submit">${icon('send')}Send</button>
  </form>`;
}

function shotHtml(v) {
  const input = `<input type="file" accept="image/*" data-r="file" hidden>`;
  if (!v.shot) {
    return `<label class="btn report-attach">${icon('camera')}${v.capturing ? 'Taking a screenshot…' : 'Attach a screenshot'}${input}</label>`;
  }
  return `<img src="${esc(v.shot)}" alt="Screenshot that will be sent">
    <div><strong>Screenshot</strong><small>${v.attached ? 'Your picture' : 'The screen you were on'}</small>
      <div class="row-actions"><label class="btn sm">Replace${input}</label><button type="button" class="btn sm" data-r="drop">Remove</button></div></div>`;
}

let open = false;

// `context` is from messageContext(); `kind` starts the toggle on 'bug' or 'idea'.
export async function openReport({ context = null, kind = 'bug' } = {}) {
  if (open) return;
  open = true;
  const v = { kind, note: '', context, shot: null, attached: false, capturing: true, busy: false };
  // Take the screenshot before the sheet covers the screen.
  window.getSelection()?.removeAllRanges();
  const capturing = captureScreen().then((s) => {
    v.capturing = false;
    if (!v.attached) v.shot = s;
  });
  await Promise.race([capturing, new Promise((r) => setTimeout(r, 1500))]);
  const [screen, version] = [currentScreen(), await appVersion()];

  sheet(formHtml(v), {
    onClose: () => (open = false),
    onMount: (el, close) => {
      const form = el.querySelector('#reportForm');
      const error = el.querySelector('.form-error');
      const paintShot = () => (el.querySelector('[data-shot]').innerHTML = shotHtml(v));
      capturing.then(paintShot);
      el.querySelector('textarea').focus({ preventScroll: true });

      form.addEventListener('change', async (e) => {
        if (e.target.name === 'kind') {
          v.kind = e.target.value;
          v.note = form.note.value;
          const label = form.querySelector('textarea').parentElement;
          label.firstChild.textContent = v.kind === 'idea' ? 'Your idea' : 'What happened?';
          form.note.placeholder = v.kind === 'idea' ? 'It would be great if…' : 'I tapped… and expected…';
        } else if (e.target.dataset.r === 'file' && e.target.files?.[0]) {
          try {
            v.shot = await blobToDataUrl(await shrink(e.target.files[0], { max: SHOT_SIDE, quality: 0.8 }));
            v.attached = true;
            v.capturing = false;
            paintShot();
          } catch {
            error.textContent = ERRORS['bad-screenshot'];
          }
        }
      });
      form.addEventListener('click', (e) => {
        if (e.target.closest('[data-r="drop"]')) {
          v.shot = null;
          v.attached = false;
          v.capturing = false;
          paintShot();
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (v.busy) return;
        const note = form.note.value.trim();
        if (!note && !v.shot) {
          error.textContent = ERRORS['empty-report'];
          return;
        }
        v.busy = true;
        error.textContent = '';
        const btn = form.querySelector('[type=submit]');
        btn.disabled = true;
        btn.textContent = 'Sending…';
        try {
          await sendReport({ kind: v.kind, note, screen, appVersion: version, device: deviceInfo(), context: v.context || {}, screenshot: v.shot || undefined });
          close();
          toast(v.kind === 'idea' ? 'Thanks for the idea. We’ll take a look.' : 'Thanks. We got it and we’ll look into it.');
        } catch (err) {
          error.textContent = ERRORS[err.code] || 'Couldn’t send just now. Please try again.';
          btn.disabled = false;
          btn.innerHTML = `${icon('send')}Send`;
        }
        v.busy = false;
      });
    },
  });
}

export async function sendReport(body) {
  if (navigator.onLine === false) throw Object.assign(new Error('offline'), { code: 'network' });
  let res;
  try {
    res = await fetch('/api/reports', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('network'), { code: 'network' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'connection'), { code: data.error });
  return data;
}

// --- Holding a chat message ------------------------------------------------------------------

// A long press on a chat message opens the report sheet for it. Holding on its words usually
// selects them instead (to look them up); then "Report" appears beside "Look up" (select-lookup.js).
export function bindReportGestures(root = document) {
  let timer = null;
  let start = null;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button > 0) return;
      const msg = e.target.closest?.('.msg[data-id]');
      if (!msg || !msg.querySelector('.bubble') || e.target.closest('button, a, input, textarea, [role="button"], .tip-panel')) return;
      start = { x: e.clientX, y: e.clientY };
      cancel();
      timer = setTimeout(() => {
        timer = null;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return; // they're selecting words
        // The release that follows shouldn't also open the tip.
        const swallow = (ev) => (ev.stopPropagation(), ev.preventDefault());
        root.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => root.removeEventListener('click', swallow, { capture: true }), 800);
        navigator.vibrate?.(12);
        openReport({ context: messageContext(msg) });
      }, LONG_PRESS);
    },
    { passive: true },
  );
  root.addEventListener('pointermove', (e) => timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_SLOP && cancel(), { passive: true });
  ['pointerup', 'pointercancel', 'dragstart'].forEach((t) => root.addEventListener(t, cancel, { passive: true }));
  window.addEventListener('scroll', cancel, { passive: true, capture: true });
}
