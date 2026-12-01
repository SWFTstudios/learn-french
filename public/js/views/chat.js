// The Chat tab: two halves behind a switch at the top.
//   Friends      real people you've invited (views/friends.js)
//   AI partners  the AI characters with missions, and the tools (views/coach.js)
// The last half picked is remembered on this device; without one, Friends if you have
// friends, otherwise AI partners. #/chat, #/coach and #/friends all land here.

import { social, onSocial, refreshFriends } from '../social.js';
import { pickHalf, savedHalf, rememberHalf, HALVES } from '../chat-tabs.js';
import { friendsHalf } from './friends.js';
import { aiPartnersHtml, bindAiPartners } from './coach.js';
import { enter } from '../anim.js';

const badge = () => `<b class="badge"${social.unread ? '' : ' hidden'} aria-label="${social.unread} unread">${social.unread > 9 ? '9+' : social.unread}</b>`;

export function renderChatHub(forced) {
  const chosen = HALVES.includes(forced) ? forced : null;
  if (chosen) rememberHalf(chosen);
  let half = chosen || pickHalf(savedHalf(), social.friends.length);
  const tab = (id, label) => `<button type="button" class="tab${half === id ? ' active' : ''}" role="tab" id="tab-${id}" data-half="${id}" aria-selected="${half === id}" aria-controls="chatHalf">${label}</button>`;

  const html = `
  <header class="page-head chat-hub-head">
    <h1>Chat</h1>
    <p class="lede">Text real friends in French, or practise with AI partners.</p>
  </header>
  <div class="tabs chat-switch" role="tablist" aria-label="Who to talk to">
    ${tab('friends', `Friends ${badge()}`)}
    ${tab('ai', 'AI partners')}
  </div>
  <div id="chatHalf" role="tabpanel" aria-labelledby="tab-${half}"></div>`;

  const bind = (root) => {
    const panel = root.querySelector('#chatHalf');
    const bar = root.querySelector('.chat-switch');
    let cleanup = null;
    let picked = !!chosen || !!savedHalf();

    const mount = (next, { animate = false } = {}) => {
      cleanup?.();
      cleanup = null;
      half = next;
      bar.querySelectorAll('[data-half]').forEach((b) => {
        const on = b.dataset.half === half;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on);
      });
      panel.setAttribute('aria-labelledby', `tab-${half}`);
      panel.dataset.half = half;
      if (half === 'friends') {
        const f = friendsHalf();
        panel.innerHTML = f.html;
        cleanup = f.bind(panel) || null;
      } else {
        panel.innerHTML = aiPartnersHtml();
        bindAiPartners(panel);
      }
      if (animate) enter(panel.firstElementChild || panel, { y: 10, gap: 0.03 });
    };
    mount(half);

    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-half]');
      if (!b || b.dataset.half === half) return;
      picked = true;
      rememberHalf(b.dataset.half);
      // One address for the page, whichever way you came in (#/friends, #/coach…).
      if (location.hash !== '#/chat') history.replaceState(null, '', '#/chat');
      mount(b.dataset.half, { animate: true });
    });
    // Arrow keys move between the two tabs.
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const next = half === 'friends' ? 'ai' : 'friends';
      bar.querySelector(`[data-half="${next}"]`).focus();
      bar.querySelector(`[data-half="${next}"]`).click();
    });

    // Unread messages on the Friends tab; and if nothing was picked yet, open on Friends
    // as soon as we learn there are friends.
    const off = onSocial(() => {
      if (!root.isConnected) return off();
      const b = bar.querySelector('[data-half="friends"] .badge');
      if (b) b.outerHTML = badge();
      if (!picked && half === 'ai' && social.friends.length) mount('friends');
    });
    if (!social.ready) refreshFriends();
  };
  return { html, bind };
}
