// A very small connection indicator. Offline: a red dot with a short message that tucks
// itself away after a few seconds (tap it or swipe it up to dismiss sooner; tap the dot to
// read it again). Back online: the dot turns green, says so, and fades out.

import { net, onNet } from '../connectivity.js';
import { account } from '../account.js';
import { icon } from '../ui.js';

const OPEN_FOR = { offline: 6000, online: 3500 };
const HIDE_AFTER_ONLINE = 9000;

export function mountNetIndicator() {
  const el = document.createElement('div');
  el.className = 'net';
  el.dataset.state = 'hidden';
  el.dataset.open = 'false';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<button type="button" class="net-dot" aria-label="Connection status"></button>
    <button type="button" class="net-pill" aria-label="Dismiss connection message"><span class="net-ic"></span><span class="net-msg"></span></button>`;
  document.body.append(el);

  const msg = el.querySelector('.net-msg');
  const ic = el.querySelector('.net-ic');
  let closeTimer;
  let hideTimer;

  const setOpen = (open) => {
    clearTimeout(closeTimer);
    el.classList.remove('leaving');
    el.dataset.open = String(open);
    if (open && el.dataset.state !== 'hidden') closeTimer = setTimeout(() => setOpen(false), OPEN_FOR[el.dataset.state]);
  };

  const show = (state) => {
    clearTimeout(hideTimer);
    el.dataset.state = state;
    if (state === 'offline') {
      ic.innerHTML = icon('wifioff');
      msg.textContent = 'No internet connection. Your progress is saved on this device.';
      el.querySelector('.net-dot').setAttribute('aria-label', 'Offline. Tap to read.');
    } else {
      ic.innerHTML = icon('wifi');
      msg.textContent = account.user ? 'Back online. Syncing your progress.' : 'Back online.';
      el.querySelector('.net-dot').setAttribute('aria-label', 'Back online');
      hideTimer = setTimeout(() => (el.dataset.state = 'hidden'), HIDE_AFTER_ONLINE);
    }
    setOpen(true);
  };

  const dismiss = () => {
    el.classList.add('leaving');
    setTimeout(() => setOpen(false), 180);
  };

  el.querySelector('.net-dot').addEventListener('click', () => (el.dataset.open === 'true' ? dismiss() : setOpen(true)));
  el.querySelector('.net-pill').addEventListener('click', dismiss);

  // Swipe up to dismiss.
  let startY = null;
  el.addEventListener('touchstart', (e) => (startY = e.touches[0].clientY), { passive: true });
  el.addEventListener(
    'touchend',
    (e) => {
      if (startY !== null && e.changedTouches[0].clientY - startY < -18) dismiss();
      startY = null;
    },
    { passive: true },
  );

  onNet((online) => show(online ? 'online' : 'offline'));
  if (!net.online) show('offline');
}
