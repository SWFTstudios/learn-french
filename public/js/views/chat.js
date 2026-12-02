// The Chat tab, in three parts behind a switch at the top:
//   Messages     your friends and groups in one list, newest first, with what's new
//                (views/friends.js), and a row of AI partners to jump into
//   Activity     what friends have practised, with Bravo (views/social-feed.js)
//   AI partners  the AI characters with missions, and the tools (views/coach.js)
// "+ New" (add a friend, start a group) and your own face ("You": profile and what friends see)
// sit in the header. The last part picked is remembered on this device; without one, Messages if
// you have friends or groups, otherwise AI partners. #/chat, #/coach and #/friends all land here.

import { account } from '../account.js';
import { social, onSocial, refreshFriends } from '../social.js';
import { pickHalf, savedHalf, rememberHalf, normalizeHalf, HALVES, activitySeenAt, unseenActivity } from '../chat-tabs.js';
import { messagesHalf, openNewSheet, openYouSheet } from './friends.js';
import { activityHalf, loadFeed } from './social-feed.js';
import { aiPartnersHtml, bindAiPartners } from './coach.js';
import { personAvatar } from '../profile.js';
import { enter } from '../anim.js';
import { icon } from '../ui.js';

const LABEL = { messages: 'Messages', activity: 'Activity', ai: 'AI partners' };

const count = (n) => (n > 9 ? '9+' : String(n));
const unreadBadge = () => `<b class="badge"${social.unread ? '' : ' hidden'} aria-label="${social.unread} unread">${count(social.unread)}</b>`;
const activityBadge = (half) => {
  const n = half === 'activity' ? 0 : unseenActivity(social.feed, activitySeenAt()).length; // looking at it counts as seen
  return `<b class="badge soft"${n ? '' : ' hidden'} aria-label="${n} new">${count(n)}</b>`;
};

// New and You: only for someone signed in (they need an account to have friends).
const actionsHtml = () =>
  account.user
    ? `<button type="button" class="btn sm" data-hub="new">${icon('plus')}New</button>
       <button type="button" class="avatar-btn" data-hub="you" aria-label="You: your profile and what friends see">${personAvatar({ name: social.me?.name || account.user.email || 'You', photo: social.me?.photo }, 'sm')}</button>`
    : '';

export function renderChatHub(forced) {
  const chosen = normalizeHalf(forced);
  if (chosen) rememberHalf(chosen);
  let half = chosen || pickHalf(savedHalf(), social.friends.length + (social.groups?.length || 0));
  const tab = (id) => `<button type="button" class="tab${half === id ? ' active' : ''}" role="tab" id="tab-${id}" data-half="${id}" aria-selected="${half === id}" aria-controls="chatHalf">${LABEL[id]}${id === 'messages' ? unreadBadge() : id === 'activity' ? activityBadge(half) : ''}</button>`;

  const html = `
  <header class="chat-hub-head">
    <h1>Chat</h1>
    <div class="chat-hub-acts" id="hubActs">${actionsHtml()}</div>
  </header>
  <div class="tabs chat-switch" role="tablist" aria-label="Chat">
    ${HALVES.map(tab).join('')}
  </div>
  <div id="chatHalf" role="tabpanel" aria-labelledby="tab-${half}"></div>`;

  const bind = (root) => {
    const panel = root.querySelector('#chatHalf');
    const bar = root.querySelector('.chat-switch');
    const acts = root.querySelector('#hubActs');
    let cleanup = null;
    let picked = !!chosen || !!savedHalf();

    const repaintBadges = () => {
      const m = bar.querySelector('[data-half="messages"] .badge');
      if (m) m.outerHTML = unreadBadge();
      const a = bar.querySelector('[data-half="activity"] .badge');
      if (a) a.outerHTML = activityBadge(half);
    };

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
      if (half === 'messages') {
        const m = messagesHalf();
        panel.innerHTML = m.html;
        cleanup = m.bind(panel) || null;
      } else if (half === 'activity') {
        const a = activityHalf();
        panel.innerHTML = a.html;
        cleanup = a.bind(panel) || null;
      } else {
        panel.innerHTML = aiPartnersHtml();
        bindAiPartners(panel);
      }
      repaintBadges();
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
    // Arrow keys move between the tabs.
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const at = HALVES.indexOf(half);
      const next = HALVES[(at + (e.key === 'ArrowRight' ? 1 : HALVES.length - 1)) % HALVES.length];
      bar.querySelector(`[data-half="${next}"]`).focus();
      bar.querySelector(`[data-half="${next}"]`).click();
    });

    // New and You.
    const paintAll = () => {
      acts.innerHTML = actionsHtml();
      cleanup?.repaint?.();
    };
    acts.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hub]');
      if (!b) return;
      if (b.dataset.hub === 'new') openNewSheet({ onChange: paintAll });
      else openYouSheet({ onChange: paintAll });
    });

    // Friends' activity: loaded once for the badge and the line on Messages.
    let feedFor = null;
    const fetchFeed = () => {
      if (!account.user || feedFor === account.user.id || !root.isConnected) return;
      feedFor = account.user.id;
      loadFeed()
        .then((items) => {
          social.feed = items;
          repaintBadges();
          if (half === 'messages') cleanup?.repaint?.();
        })
        .catch(() => (feedFor = null));
    };

    // Unread messages, a new friend or name: keep the header and tabs current. If nothing was picked
    // yet, open on Messages as soon as we learn there are friends or groups.
    const off = onSocial(() => {
      if (!root.isConnected) return off();
      repaintBadges();
      acts.innerHTML = actionsHtml();
      fetchFeed();
      if (!picked && half === 'ai' && (social.friends.length || social.groups?.length)) mount('messages');
    });
    acts.innerHTML = actionsHtml();
    fetchFeed();
    if (!social.ready) refreshFriends();
  };
  return { html, bind };
}
