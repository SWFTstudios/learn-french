// Friends: the real-people half of the Chat tab. Invite someone (a link or an email, each for
// one person and single use); once they accept, you can text each other in French. It works
// like the AI partners: phrases from the course light up as they're used (on both sides, found
// on the device), the coach privately reviews your own messages and marks the conversation
// moves you used, and every message earns XP. Friends who share it can see each other's
// progress (streak, level, XP this week, words known). New messages arrive every few seconds
// while the chat is open.
//
// The coach's tips on a message are shown to both people (views/tip-panel.js): the bubble takes a
// faint wash that warms with how much needed fixing, a small "i" opens the details in place, and
// the writer can rewrite the message (it shows as edited, the original stays readable). Each
// person has a profile: photo, name and @username (profile.js).
//
// Friends can also see each other's activity (XP, new words, levels, streaks) and words, share
// lists of words, and chat in groups (views/social-feed.js).
//
//   #/chat (Friends)   friends' activity, invites, your friends and groups (also #/friends)
//   #/friends/<room>   a conversation with a friend, or a group (group rooms start with "g-")
//   #/invite/<code>    an invite someone sent you: nothing happens until you tap Accept

import { FILTERS, filterConversations, filterCounts, withDayDividers, timeLabel } from '../chat-ui.js';
import { chatTheme, ownedThemes } from '../rewards.js';
import { account, onAccount } from '../account.js';
import { social, onSocial, refreshFriends, socialApi, socialError, rememberInvite, forgetInvite, inviteLink, saveProfile } from '../social.js';
import { state, save, addChatXp, chatXpToday, today, touchSettings, addToNotebook } from '../store.js';
import { syncNow } from '../account.js';
import { recordEvidence } from '../adaptive.js';
import { recordVocab, tokenize } from '../vocab.js';
import { newCard } from '../srs.js';
import { post } from '../api.js';
import { canListen } from '../speech.js';
import { findSpans, highlightHtml } from '../highlight.js';
import { FN_BY_ID } from '../data/functions.js';
import { SPEAKING_PROMPTS } from '../data/prompts.js';
import { xpChip, dictate } from './coach.js';
import { personAvatar, myProfileHtml, openProfileSheet } from '../profile.js';
import { hasTip, bubbleTint, bubbleTone, tipButtonHtml, tipPanelHtml, editedChipHtml, editFormHtml } from './tip-panel.js';
import { esc, fr, on, icon, hueStyle, toast, sheet, plural, playBtn } from '../ui.js';
import { activityText, wordShareHtml, openWordShare, addSharedWords, shareWordsSheet, newGroupSheet, groupMenu, groupAvatar } from './social-feed.js';
import { conversationList, unseenActivity, activitySeenAt } from '../chat-tabs.js';
import { SCENARIOS } from '../data/scenarios.js';
import { avatar as partnerAvatar } from '../avatars.js';

const POLL = 2500;
const POLL_SLOW = 10_000;

// Opening a link straight into a friends page: wait until we know who's signed in.
const accountReady = () =>
  account.ready
    ? Promise.resolve()
    : new Promise((resolve) => {
        const off = onAccount(() => account.ready && (off(), resolve()));
      });

const FP_SHEET = 'fp-sheet';
// A person's avatar: pass their name, or the friend (name and photo).
const avatar = (who, cls = '') => personAvatar(typeof who === 'string' ? { name: who } : who, cls);

function ago(ts) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}

const nameForm = (value = '', label = 'Your name', hint = 'This is what friends see. Your email stays private.') => `
  <form class="settings name-form" id="nameForm" novalidate>
    <label>${label}<input name="name" maxlength="24" autocomplete="nickname" required value="${esc(value)}" placeholder="e.g. Ada"><small>${hint}</small></label>
    <p class="form-error" role="alert"></p>
    <button class="btn primary" type="submit">Save</button>
  </form>`;

async function saveName(form) {
  const name = new FormData(form).get('name');
  const err = form.querySelector('.form-error');
  err.textContent = '';
  try {
    const res = await socialApi('/api/friends/name', { body: { name } });
    social.me = { ...(social.me || {}), name: res.name };
    return res;
  } catch (e) {
    err.textContent = socialError(e);
    return null;
  }
}

// --- Friend progress -------------------------------------------------------------------------------

const DAY_NAME = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en', { weekday: 'narrow' });
const DAY_LONG = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en', { weekday: 'long' });
const bothToday = (p) => !!p?.today && (state.days[today()] || 0) > 0;

// One compact line for the friends list: streak · level · XP this week.
export function progressLine(p) {
  if (!p) return '<span class="fp-line none">No progress shared yet</span>';
  return `<span class="fp-line"><span class="fp-flame${p.streak ? ' lit' : ''}">${icon('flame')}${p.streak}</span><span>${esc(p.level || '–')}</span><span>${p.weekXp} xp this week</span></span>`;
}

// The small panel that opens from a conversation. Encouraging, never a ranking.
// `who`: the friend's name, or the friend ({ name, username, photo }). `head: false` leaves out the
// name and photo (the profile page shows them bigger above).
export function progressPanelHtml(who, p, room = null, { head: withHead = true } = {}) {
  const person = typeof who === 'string' ? { name: who } : who || {};
  const name = person.name || 'Your friend';
  const more = room ? `<a class="btn" href="#/friend/${encodeURIComponent(room)}" data-close>${icon('user')}Their profile, words and activity</a>` : '';
  const head = withHead ? `<div class="fp-head">${avatar(person, 'big')}<div><h3>${esc(name)}</h3>${person.username ? `<p class="fp-user">@${esc(person.username)}</p>` : ''}<p class="muted">Their progress, shared with friends</p></div></div>` : '';
  if (!p) {
    return `<section class="fp-panel">${head}<div class="fp-empty"><strong>No progress shared yet</strong><p class="muted">It appears here once ${esc(name)} practises and syncs with sharing on.</p></div>${more}</section>`;
  }
  const cheer = bothToday(p)
    ? `<p class="fp-both">${icon('flame')}<span>You both practised today. Keep each other going!</span></p>`
    : p.streak
      ? `<p class="fp-cheer">${esc(name)} is on a ${p.streak}-day streak. A message in French keeps you both going.</p>`
      : `<p class="fp-cheer">A message in French is a nice nudge to practise together.</p>`;
  return `<section class="fp-panel">${head}${cheer}
    <div class="fp-stats">
      <span class="stat"><b class="sub">${p.streak}</b><span>day streak</span></span>
      <span class="stat"><b>${p.best}</b><span>best streak</span></span>
      <span class="stat"><b class="fp-lvl">${esc(p.level || '–')}</b><span>level</span></span>
      <span class="stat"><b class="teal">${p.weekXp}</b><span>xp this week</span></span>
      <span class="stat"><b>${p.known}</b><span>words known</span></span>
    </div>
    <div class="fp-week" role="img" aria-label="${p.week.filter((d) => d.on).length} of the last 7 days practised">
      ${p.week.map((d) => `<span class="fp-day${d.on ? ' on' : ''}" title="${esc(DAY_LONG(d.day))}${d.on ? ': practised' : ''}"><i></i><small>${esc(DAY_NAME(d.day))}</small></span>`).join('')}
    </div>
    ${more}
  </section>`;
}

export const openProgressPanel = (name, p, room) => sheet(progressPanelHtml(name, p, room), { onMount: (el) => el.classList.add(FP_SHEET) });

// --- Chat → Messages -------------------------------------------------------------------------------

function signedOutHtml() {
  return `<section class="card friends-intro">
    <h3>${icon('dialogue')} Practise with real people</h3>
    <ul class="ticks">
      <li>Invite a friend and, once they accept, text each other in French.</li>
      <li>Phrases you're learning light up as either of you uses them.</li>
      <li>Language tips on every message, for you and your friend: what to fix and how much was right.</li>
      <li>Every message earns XP and keeps your streak going.</li>
      <li>See each other's streak and progress, if you both choose to share it.</li>
    </ul>
    <a class="btn primary big" href="#/account">${icon('user')}Create a free account</a>
    <p class="hint">An account keeps your conversations and progress on every device.</p>
  </section>`;
}


// --- Chat → Messages: friends and groups in one list ---------------------------------------------------

// One conversation, friend or group: who, the last thing said, when, and what's new.
function convoRowHtml(c) {
  const isGroup = c.kind === 'group';
  const unread = c.unread || 0;
  const prefix = isGroup ? (c.lastBy ? `${c.lastBy}: ` : '') : c.lastMine ? 'You: ' : '';
  const last = c.lastText ? `${esc(prefix)}${esc(c.lastText)}` : '';
  const quiet = isGroup ? `You, ${c.members.join(', ') || 'nobody else yet'}` : 'Say bonjour!';
  const streak = !isGroup && c.progress?.streak ? `<span class="fp-flame lit" title="${c.progress.streak}-day streak">${icon('flame')}${c.progress.streak}</span>` : '';
  return `<a class="list-row convo-row${unread ? ' has-unread' : ''}" href="#/friends/${encodeURIComponent(c.room)}">
    ${isGroup ? groupAvatar(c.name) : avatar(c)}
    <div class="convo-main">
      <strong>${esc(c.name)}${c.username ? ` <span class="uname">@${esc(c.username)}</span>` : ''}</strong>
      <span class="convo-last${last ? '' : ' none'}">${last || esc(quiet)}</span>
    </div>
    <span class="convo-side">${c.lastAt ? `<time>${ago(c.lastAt)}</time>` : ''}${unread ? `<b class="badge unread-pill" aria-label="${plural(unread, 'unread message')}">${unread}</b>` : streak}</span>
  </a>`;
}

// Search and filter tabs above the list. The state lives here so a repaint (a new message arriving)
// keeps what you typed and the tab you picked.
const inbox = { q: '', f: 'all' };
function inboxToolsHtml(rows) {
  const n = filterCounts(rows);
  return `<div class="inbox-tools">
    <label class="inbox-search">${icon('search')}<input type="search" id="inboxSearch" placeholder="Search conversations" aria-label="Search conversations" autocomplete="off" value="${esc(inbox.q)}"></label>
    <div class="inbox-filters" role="group" aria-label="Show">${FILTERS.map(([id, label]) => `<button type="button" class="chip${inbox.f === id ? ' on' : ''}" data-filter="${id}" aria-pressed="${inbox.f === id}">${label}<b>${n[id]}</b></button>`).join('')}</div>
  </div>`;
}
function inboxListHtml(rows) {
  const shown = filterConversations(rows, inbox);
  return shown.length
    ? `<div class="list convo-list">${shown.map(convoRowHtml).join('')}</div>`
    : `<p class="empty inbox-empty">${inbox.q ? `No conversations match “${esc(inbox.q)}”.` : inbox.f === 'unread' ? 'You’re all caught up.' : 'Nothing here yet.'}</p>`;
}

// The AI partners as a row of faces: a quick way into a conversation without leaving the list.
const aiStripHtml = () => `<section class="ai-strip" aria-label="AI partners">
  <div class="strip-head"><h2 class="section-title">Practise with AI</h2><a class="link" href="#/chat?with=ai">See all</a></div>
  <div class="ai-scroll">${SCENARIOS.map((s) => {
    const chat = state.chats[s.id];
    const going = chat?.messages?.length > 1 && !chat?.done;
    return `<a class="ai-chip${going ? ' going' : ''}" href="#/coach/chat/${s.id}" aria-label="${esc(s.name)}, AI partner${going ? ', conversation in progress' : ''}">${partnerAvatar(s.id, { name: s.name, hue: s.hue })}<span>${esc(s.name)}</span></a>`;
  }).join('')}</div>
</section>`;

// What friends have done since you last looked: one line that takes you to the Activity tab.
function teaserHtml() {
  const items = unseenActivity(social.feed, activitySeenAt());
  if (!items.length) return '';
  return `<a class="act-teaser" href="#/chat?with=activity"><span class="act-teaser-ic">${icon('sparkle')}</span><span class="act-teaser-t"><span>${activityText(items[0])}</span>${items.length > 1 ? `<small>and ${items.length - 1} more</small>` : ''}</span>${icon('next', 'chev')}</a>`;
}

const waitingRowHtml = () => {
  const n = (social.invites || []).length;
  return n ? `<button type="button" class="list-row invite-waiting" data-act="new">${icon('link')}<div><strong>${plural(n, 'invite')} waiting</strong><span>Waiting for them to accept. Tap to manage.</span></div>${icon('next', 'chev')}</button>` : '';
};

function messagesBodyHtml() {
  if (!account.ready || (account.user && !social.ready)) return '<p class="muted">Loading…</p>';
  if (!account.user) return signedOutHtml();
  if (social.error === 'off') return `<div class="banner">${icon('settings')}<span>Friends aren't switched on on this server yet.</span></div>`;
  if (!social.me?.name) {
    return `<section class="card">
      <h3>First, your name</h3>
      <p class="muted">Pick the name your friends will see. You can change it any time.</p>
      ${nameForm()}
    </section>`;
  }
  const rows = conversationList(social.friends, social.groups);
  return `
  ${social.needsUpdate ? `<div class="banner" role="status">${icon('settings')}<span>Parlons is finishing an update. Your friends and conversations are all here; photos, usernames and rewriting your messages will switch on in a few minutes.</span></div>` : ''}
  ${teaserHtml()}
  ${waitingRowHtml()}
  ${
    rows.length
      ? `${inboxToolsHtml(rows)}<div id="inboxList">${inboxListHtml(rows)}</div>`
      : `<section class="hero hero-coach invite-hero add-friend">
    <span class="hero-label">Add a friend</span>
    <span class="hero-title sm">Practise with someone you know</span>
    <span class="hero-sub">Invite a classmate, a French-speaking friend or a language partner. Each invite is for one person and works once.</span>
    <div class="hero-foot"><button class="btn go" data-act="new">${icon('plus')}Invite someone</button></div>
  </section>`
  }
  ${aiStripHtml()}`;
}

const when = (ts) => (ts ? new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'short' }) : '');

// The "Share my progress with friends" choice. It syncs like the other settings, and the
// server stops showing the numbers at the next sync (started straight away).
export function setShareProgress(on) {
  state.settings.shareProgress = !!on;
  touchSettings();
  save();
  syncNow();
  toast(on ? 'Friends can see your progress.' : 'Your progress is private now.');
}

export function setShareWords(on) {
  state.settings.shareWords = !!on;
  touchSettings();
  save();
  syncNow();
  toast(on ? 'Friends can see your words.' : 'Your words are private now.');
}

// "Show my language tips to friends": saved on the server straight away, since it applies to
// messages already sent as well as new ones.
async function setShareTips(box) {
  const on = box.checked;
  box.disabled = true;
  try {
    social.me = (await saveProfile({ shareTips: on })).me;
    toast(on ? 'Friends can see the tips on your messages.' : 'Only you see the tips on your messages now.');
  } catch (err) {
    box.checked = !on;
    toast(socialError(err));
  }
  box.disabled = false;
}

// The sheet with a fresh invite link: share it, or copy it.
function inviteSheet(code) {
  const link = inviteLink(code);
  sheet(`<h3>Your invite link</h3>
    <p class="muted">Send it to one person. It works once, for 14 days, and they'll need to accept before you can message each other.</p>
    <p class="invite-link selectable">${esc(link)}</p>
    <div class="row-actions">${navigator.share ? `<button class="btn go" data-s="share">${icon('upload')}Share</button>` : ''}<button class="btn${navigator.share ? '' : ' go'}" data-s="copy">${icon('link')}Copy link</button></div>`, {
    onMount: (el) =>
      on(el, 'click', '[data-s]', async (b) => {
        if (b.dataset.s === 'copy') {
          try {
            await navigator.clipboard.writeText(link);
            toast('Link copied.');
          } catch {
            toast('Select the link above to copy it.');
          }
        } else {
          try {
            await navigator.share({ title: 'Parlons', text: `Practise French with me on Parlons (${social.me?.name || ''})`, url: link });
          } catch {
            /* cancelled */
          }
        }
      }),
  });
}


const waitingListHtml = (waiting) =>
  waiting.length
    ? `<h4>Waiting for them to accept</h4><div class="list invite-list">${waiting
        .map(
          (i) => `<div class="list-row invite-row">
      <span class="avatar invite-ic" aria-hidden="true">${icon(i.kind === 'email' ? 'upload' : 'link')}</span>
      <div><strong>${i.kind === 'email' ? esc(i.to || 'Email invite') : 'Invite link'}</strong><span>${i.kind === 'email' ? 'Emailed' : 'Made'} ${esc(when(i.at))} · until ${esc(when(i.expiresAt))}</span></div>
      <span class="invite-acts">${i.kind === 'link' ? `<button class="btn sm" data-copy="${esc(i.code)}" aria-label="Copy this invite link">${icon('link')}<span class="hide-xs">Copy</span></button>` : ''}<button class="btn sm danger" data-cancel="${esc(i.code)}">Cancel</button></span>
    </div>`,
        )
        .join('')}</div>`
    : '';

// "+ New": add a friend (a link, or an email) or start a group.
export function openNewSheet({ onChange } = {}) {
  if (!social.me?.name) {
    sheet(`<h3>First, your name</h3><p class="muted">Pick the name your friends will see. You can change it any time.</p>${nameForm()}`, {
      onMount: (s, close) =>
        s.querySelector('#nameForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!(await saveName(e.target))) return;
          close();
          await refreshFriends();
          onChange?.();
          openNewSheet({ onChange });
        }),
    });
    return;
  }
  const hasFriends = social.friends.length > 0;
  sheet(
    `<h3>New</h3>
    <section class="new-sec">
      <h4>Add a friend</h4>
      <p class="muted">Each invite is for one person and works once. You can message each other after they accept.</p>
      <div class="row-actions"><button class="btn go" data-n="link">${icon('plus')}Create an invite link</button></div>
      <form class="invite-email" id="emailForm" novalidate>
        <label>Or invite by email<span class="inline-field"><input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="friend@example.com" required><button class="btn primary" type="submit">Send</button></span></label>
        <p class="form-error" role="alert"></p>
      </form>
      <div id="newWaiting">${waitingListHtml(social.invites || [])}</div>
    </section>
    <section class="new-sec">
      <h4>Start a group</h4>
      <p class="muted">Chat in French with a few of your friends at once.</p>
      <div class="row-actions"><button class="btn" data-n="group"${hasFriends ? '' : ' disabled'}>${icon('plus')}Start a group</button></div>
      ${hasFriends ? '' : '<p class="hint">Groups are for your friends: add someone first.</p>'}
    </section>`,
    {
      onMount: (s, close) => {
        const repaintWaiting = () => {
          s.querySelector('#newWaiting').innerHTML = waitingListHtml(social.invites || []);
          onChange?.();
        };
        on(s, 'click', '[data-n="link"]', async (el) => {
          el.disabled = true;
          try {
            const res = await socialApi('/api/friends/code');
            social.invites = [res.invite, ...(social.invites || [])];
            close();
            onChange?.();
            inviteSheet(res.code);
          } catch (er) {
            toast(socialError(er));
            el.disabled = false;
          }
        });
        on(s, 'click', '[data-n="group"]', () => (close(), newGroupSheet()));

        s.querySelector('#emailForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.target;
          const err = form.querySelector('.form-error');
          const btn = form.querySelector('button');
          err.textContent = '';
          btn.disabled = true;
          try {
            const res = await socialApi('/api/friends/email', { body: { email: new FormData(form).get('email') } });
            form.reset();
            toast(res.already ? 'Already invited today.' : 'Invite sent. They’ll need to accept it.');
            document.activeElement?.blur();
            await refreshFriends();
            repaintWaiting();
          } catch (er) {
            err.textContent = socialError(er);
          }
          btn.disabled = false;
        });

        on(s, 'click', '[data-copy]', async (el) => {
          const link = inviteLink(el.dataset.copy);
          try {
            await navigator.clipboard.writeText(link);
            toast('Link copied. It works once, for one person.');
          } catch {
            sheet(`<h3>Your invite link</h3><p class="invite-link selectable">${esc(link)}</p>`);
          }
        });
        on(s, 'click', '[data-cancel]', (el) => {
          sheet(`<h3>Cancel this invite?</h3><p>The link stops working. You can always send a new one.</p><div class="row-actions"><button class="btn danger" data-confirm>Cancel invite</button><button class="btn" data-close>Keep it</button></div>`, {
            onMount: (c, closeConfirm) =>
              c.querySelector('[data-confirm]').addEventListener('click', async () => {
                try {
                  await socialApi('/api/friends/cancel', { body: { code: el.dataset.cancel } });
                  social.invites = (social.invites || []).filter((i) => i.code !== el.dataset.cancel);
                  closeConfirm();
                  repaintWaiting();
                  toast('Invite cancelled.');
                } catch (er) {
                  toast(socialError(er));
                }
              }),
          });
        });
      },
    },
  );
}

// "You": your photo, name and username, and who sees what.
export function openYouSheet({ onChange } = {}) {
  const share = state.settings.shareProgress !== false;
  const shareWords = share && state.settings.shareWords !== false;
  const shareTips = social.me?.shareTips !== false;
  sheet(
    `<h3>You, in Chat</h3>
    ${myProfileHtml()}
    <div class="you-prefs">
      <label class="share-row"><span><strong>Share my progress with friends</strong><span>Your streak, level, XP, new words and milestones, as they happen. Only friends see it.</span></span><input type="checkbox" class="toggle" role="switch" data-act="share-progress"${share ? ' checked' : ''}></label>
      <label class="share-row${share ? '' : ' off'}"><span><strong>Share my words with friends</strong><span>Friends can browse the words in My words and add them to their own notebook.</span></span><input type="checkbox" class="toggle" role="switch" data-act="share-words"${shareWords ? ' checked' : ''}${share ? '' : ' disabled'}></label>
      <label class="share-row"><span><strong>Show my language tips to friends</strong><span>The coach's notes on your messages (what was off, the fix, how much was right) show to the friend you wrote to. Your XP stays private.</span></span><input type="checkbox" class="toggle" role="switch" data-act="share-tips"${shareTips ? ' checked' : ''}></label>
    </div>`,
    {
      onMount: (s, close) => {
        s.addEventListener('change', (e) => {
          if (e.target.matches('[data-act="share-progress"]')) {
            setShareProgress(e.target.checked);
            const words = s.querySelector('[data-act="share-words"]');
            words.disabled = !e.target.checked;
            words.closest('.share-row').classList.toggle('off', !e.target.checked);
            onChange?.();
          }
          if (e.target.matches('[data-act="share-words"]')) setShareWords(e.target.checked);
          if (e.target.matches('[data-act="share-tips"]')) setShareTips(e.target);
        });
        on(s, 'click', '[data-act="edit-profile"]', () => {
          close();
          openProfileSheet({ onSaved: () => onChange?.() });
        });
      },
    },
  );
}

// Chat → Messages. `root` is the element the half is drawn into; returns a cleanup function
// (with a `repaint` for the hub to call when something it knows about, like activity, changes).
export function messagesHalf() {
  const html = `<div id="msgBody">${messagesBodyHtml()}</div>`;

  const bind = (root) => {
    const body = root.querySelector('#msgBody');
    const paint = () => {
      if (!body.isConnected) return off();
      if (body.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox])')) return; // don't wipe what they're typing
      body.innerHTML = messagesBodyHtml();
    };
    const offSocial = onSocial(paint);
    // Opened straight on Chat: who's signed in is only known a moment later.
    let who = `${account.ready}:${account.user?.id}`;
    const offAccount = onAccount(() => {
      const now = `${account.ready}:${account.user?.id}`;
      if (now !== who) (who = now), paint();
    });
    const off = () => (offSocial(), offAccount());
    refreshFriends();

    body.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (e.target.id !== 'nameForm') return;
      if (await saveName(e.target)) {
        document.activeElement?.blur();
        await refreshFriends();
        paint();
      }
    });
    on(body, 'click', '[data-act="new"]', () => openNewSheet({ onChange: paint }));
    // Search and filter only redraw the list, so the search box keeps focus while you type.
    const relist = () => {
      const list = body.querySelector('#inboxList');
      if (list) list.innerHTML = inboxListHtml(conversationList(social.friends, social.groups));
    };
    body.addEventListener('input', (e) => {
      if (e.target.id !== 'inboxSearch') return;
      inbox.q = e.target.value;
      relist();
    });
    on(body, 'click', '[data-filter]', (el) => {
      inbox.f = el.dataset.filter;
      body.querySelectorAll('[data-filter]').forEach((b) => {
        b.classList.toggle('on', b === el);
        b.setAttribute('aria-pressed', b === el);
      });
      relist();
    });
    off.repaint = paint;
    return off;
  };
  return { html, bind };
}

// --- #/invite/<code> -------------------------------------------------------------------------------

export function renderInvite(code) {
  const html = `
  <header class="page-head"><p class="eyebrow">Invitation</p><h1 id="inviteTitle">Practise French together</h1></header>
  <div id="inviteBody"><p class="muted">Loading…</p></div>`;
  const bind = async (root) => {
    const box = root.querySelector('#inviteBody');
    await accountReady();
    let from;
    try {
      from = (await socialApi(`/api/friends/invite?code=${encodeURIComponent(code || '')}`, { method: 'GET' })).name;
    } catch (err) {
      forgetInvite();
      box.innerHTML = `<section class="card"><p>${esc(socialError(err))}</p><a class="btn" href="#/">Back to Today</a></section>`;
      return;
    }
    root.querySelector('#inviteTitle').textContent = `${from} invited you to practise French`;
    // Consent, in plain words. Nothing is created until the Accept button is tapped.
    const consent = `<p class="consent"><strong>${esc(from)}</strong> would like to practise French with you. If you accept, you can message each other. You can remove or block them at any time.</p>`;
    if (!account.user) {
      rememberInvite(code);
      box.innerHTML = `<section class="card friends-intro">
        <div class="profile-row">${avatar(from, 'big')}${consent}</div>
        <a class="btn primary big" href="#/account">${icon('user')}Create a free account to accept</a>
        <p class="hint">Already have one? Log in on the same page; you'll come straight back here.</p>
      </section>`;
      return;
    }
    if (!social.ready) await refreshFriends();
    const named = () => !!social.me?.name;
    box.innerHTML = `<section class="card invite-card">
      <div class="profile-row">${avatar(from, 'big')}${consent}</div>
      <div id="inviteName">${named() ? '' : `<p class="muted">First, the name ${esc(from)} will see.</p>${nameForm('', 'Your name', `Your email stays private.`)}`}</div>
      <p class="form-error" role="alert" id="acceptErr"></p>
      <div class="row-actions"><button class="btn primary big" data-act="accept"${named() ? '' : ' disabled'}>${icon('check')}Accept</button><a class="btn" href="#/" data-act="decline">Not now</a></div>
    </section>`;
    on(box, 'click', '[data-act="decline"]', () => forgetInvite());
    // Saving a name only saves the name. Accepting is always its own, separate tap.
    box.querySelector('#nameForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await saveName(e.target))) return;
      box.querySelector('#inviteName').innerHTML = `<p class="muted">${esc(from)} will see you as <strong>${esc(social.me.name)}</strong>.</p>`;
      box.querySelector('[data-act="accept"]').disabled = false;
    });
    on(box, 'click', '[data-act="accept"]', async (btn) => {
      if (!named()) return;
      btn.disabled = true;
      try {
        const res = await socialApi('/api/friends/accept', { body: { code } });
        forgetInvite();
        await refreshFriends();
        toast(res.existing ? `You're already friends with ${from}.` : `You and ${from} are now friends.`);
        location.hash = `#/friends/${encodeURIComponent(res.room)}`;
      } catch (err) {
        if (err.code === 'invite-invalid' || err.code === 'invite-self') forgetInvite();
        box.querySelector('#acceptErr').textContent = socialError(err);
        btn.disabled = false;
      }
    });
  };
  return { html, bind };
}

// --- #/friends/<room> ---------------------------------------------------------------------------

// What you're learning in this conversation, worked out from the messages so far.
export function learningSummary(messages, vocab = state.vocab || {}) {
  const texts = messages.filter((m) => m.kind === 'text');
  const mine = texts.filter((m) => m.mine);
  const xp = mine.reduce((n, m) => n + (Number(m.coach?.xp) || 0), 0);
  const moves = [...new Set(mine.flatMap((m) => (m.coach?.moves || []).map((x) => x.fn)))].filter((f) => FN_BY_ID.has(f));
  const phrases = new Map();
  for (const m of texts) {
    for (const s of findSpans(m.text, m.coach?.moves)) {
      if (s.kind === 'move' || !s.id) continue;
      const p = phrases.get(s.id) || { id: s.id, fr: s.fr, en: s.en, fn: s.fn, learning: s.learning, from: s.kind, byMe: 0, byThem: 0 };
      if (m.mine) p.byMe += 1;
      else p.byThem += 1;
      phrases.set(s.id, p);
    }
  }
  const firstMine = mine.length ? Math.min(...mine.map((m) => m.at)) : Infinity;
  const words = [...new Set(mine.flatMap((m) => tokenize(m.text)))];
  const newWords = words.filter((w) => Object.prototype.hasOwnProperty.call(vocab, w) && Number(vocab[w]?.[2]) >= firstMine - 2000);
  return { xp, moves, phrases: [...phrases.values()], words: words.length, newWords };
}

function learningHtml(sum, open) {
  const bits = [`<b>+${sum.xp}</b> xp`, plural(sum.moves.length, 'move'), plural(sum.phrases.length, 'phrase'), plural(sum.newWords.length, 'new word')];
  return `<details class="learn-strip"${open ? ' open' : ''}>
    <summary>${icon('sparkle')}<span>${bits.join(' · ')}</span></summary>
    <div class="learn-body">
      ${sum.moves.length ? `<p class="muted">Moves you've used</p><div class="chips">${sum.moves.map((f) => `<a class="chip fn sm" style="${hueStyle(FN_BY_ID.get(f).hue)}" href="#/move/${f}">${esc(FN_BY_ID.get(f).name)}</a>`).join('')}</div>` : ''}
      ${
        sum.phrases.length
          ? `<p class="muted">Phrases from your course in this chat</p><ul class="chunks">${sum.phrases
              .map((p) => {
                const inReviews = p.from === 'notebook' || !!state.cards[p.id];
                const who = [p.byMe ? 'you' : '', p.byThem ? 'them' : ''].filter(Boolean).join(' & ');
                return `<li><div><strong>${fr(p.fr.split(' / ')[0])}</strong><span>${esc(p.en || '')} · used by ${who}</span></div>${playBtn(p.fr.split(' / ')[0])}<button class="btn sm${inReviews ? ' done' : ''}" data-add="${esc(p.id)}"${inReviews ? ' disabled' : ''}>${inReviews ? `${icon('check')}Learning` : `${icon('plus')}Review`}</button></li>`;
              })
              .join('')}</ul>`
          : ''
      }
      ${sum.newWords.length ? `<p class="muted">New words you've used here</p><div class="chips">${sum.newWords.slice(0, 40).map((w) => `<span class="chip sm" lang="fr">${esc(w)}</span>`).join('')}</div>` : ''}
      ${!sum.moves.length && !sum.phrases.length && !sum.newWords.length ? '<p class="muted">As you chat, the phrases and moves you use collect here.</p>' : ''}
    </div>
  </details>`;
}

const ideasHtml = (list) =>
  list?.length
    ? `<span class="muted">Ideas:</span>${list.map((x) => `<button class="suggestion" data-act="use" data-text="${esc(x.fr)}" ${FN_BY_ID.has(x.fn) ? `style="${hueStyle(FN_BY_ID.get(x.fn).hue)}"` : ''}><span>${fr(x.fr)}</span><small>${esc(x.en)}</small></button>`).join('')}`
    : '';

function topicHtml(messages, friendName) {
  const t = [...messages].reverse().find((m) => m.kind === 'topic');
  if (!t) return '';
  const p = SPEAKING_PROMPTS.find((x) => x.fr === t.text);
  return `<div class="mission topic-banner">${icon('target')}<div><strong>${t.mine ? 'You suggested' : `${esc(t.by || friendName)} suggested`}: talk about</strong><p lang="fr">${fr(t.text)}</p>${p ? `<p class="muted">${esc(p.en)}</p><div class="chips">${p.use.map((u) => `<span class="chip sm" lang="fr">${fr(u)}</span>`).join('')}</div>` : ''}</div></div>`;
}

// One message. `friend`: who you're talking to ({ name, photo? }; in a group just a name, and `by` names the sender).
// `ui`: which tips are open and which message is being rewritten.
function messageHtml(m, friend, { seen, group = false, ui }) {
  const friendName = friend.name;
  const from = group ? m.by || 'Someone' : friendName;
  const sender = group ? { name: from } : friend; // groups show initials; a friend chat shows their photo
  if (m.kind === 'event') return `<p class="event-msg">${esc(m.text)}</p>`;
  if (m.kind === 'topic') {
    return `<div class="topic-msg"><span class="mono">${m.mine ? 'You' : esc(from)} suggested a topic</span><strong lang="fr">${fr(m.text)}</strong></div>`;
  }
  const by = group && !m.mine ? `<span class="msg-by">${esc(from)}</span>` : '';
  if (m.kind === 'words') {
    if (!m.mine) return `<div class="msg a ws-msg" data-id="${esc(m.id)}">${avatar(sender, 'sm')}<div class="bubble">${by}${wordShareHtml(m, from)}</div></div>`;
    return `<div class="msg b ws-msg" data-id="${esc(m.id)}"><div class="bubble">${wordShareHtml(m, from)}</div></div>${seen ? `<span class="msg-status">${esc(seen)}</span>` : ''}`;
  }

  // A text message. Its bubble carries the language tip: a faint wash, a small "i" and, when opened, the details.
  const open = ui.open.has(m.id);
  const editing = ui.editing?.id === m.id;
  const tip = hasTip(m);
  const tint = bubbleTint(m);
  const cls = `bubble${bubbleTone(m)}${tip && !editing ? ' has-tip' : ''}${open ? ' tip-open' : ''}${editing ? ' editing' : ''}`;
  const style = tint ? ` style="${tint}"` : '';
  const line = `<div class="fr-line inspectable" data-inspect="${esc(m.text)}" tabindex="0">${highlightHtml(m.text, m.coach?.moves, m.coach?.feedback?.issues)}</div>`;
  const inner = editing
    ? `${editFormHtml(m, ui.editing.draft, ui.editing.busy)}${open ? tipPanelHtml(m, { editing: true }) : ''}`
    : `${tip ? tipButtonHtml(m, open) : ''}${line}${open ? tipPanelHtml(m) : ''}`;
  const edited = m.edited ? editedChipHtml(m, open) : '';
  const stamp = m.pending || !m.at ? '' : `<time class="bt" datetime="${new Date(m.at).toISOString()}">${timeLabel(m.at)}</time>`;
  const wide = open || editing ? ' wide' : ''; // an open tip uses the whole row
  if (!m.mine) return `<div class="msg a${wide}" data-id="${esc(m.id)}">${avatar(sender, 'sm')}<div class="${cls}"${style}>${by}${inner}${stamp}</div>${wide ? '' : playBtn(m.text)}</div>${edited}`;
  const c = m.coach || {};
  const status = m.pending ? '<span class="msg-status">Sending…</span>' : m.coaching ? '<span class="msg-status">Coach is reading…</span>' : seen ? `<span class="msg-status">${esc(seen)}</span>` : '';
  return `<div class="msg b${m.pending ? ' pending' : ''}${wide}" data-id="${esc(m.id)}"><div class="${cls}"${style}>${inner}${stamp}</div></div>${xpChip({ xp: c.xp, xpWhy: c.why })}${status}${edited}`;
}

// The button in a conversation's header that opens the friend's progress panel.
const progressChip = (p) =>
  p
    ? `<button class="fp-chip" data-act="progress" aria-label="See their progress: ${p.streak}-day streak${p.level ? `, level ${esc(p.level)}` : ''}"><span class="fp-flame${p.streak ? ' lit' : ''}">${icon('flame')}${p.streak}</span>${p.level ? `<span>${esc(p.level)}</span>` : ''}</button>`
    : `<button class="fp-chip" data-act="progress" aria-label="Their progress">${icon('flame')}<span class="hide-xs">Progress</span></button>`;

const groupSub = (members) => (members?.length ? `You, ${members.filter((m) => !m.me).map((m) => m.name).join(', ')}` : 'Group');

export function renderRoom(roomId) {
  const isGroup = String(roomId).startsWith('g-');
  const friend = isGroup ? null : social.friends.find((f) => f.room === roomId);
  const group = isGroup ? (social.groups || []).find((g) => g.room === roomId) : null;
  const title = (isGroup ? group?.name : friend?.name) || '…';
  const html = `
  <div class="chat-page adaptive-chat friend-chat${isGroup ? ' group-chat' : ''} theme-${chatTheme(state)}">
    <a href="#/chat?with=friends" class="back">${icon('back')}Chat</a>
    <header class="chat-head" id="roomHead">
      ${isGroup ? groupAvatar(title) : `<a href="#/friend/${encodeURIComponent(roomId)}" class="head-av" aria-label="${esc(title)}’s profile">${avatar(friend || title)}</a>`}
      <div><h1 id="friendName">${esc(title)}</h1><span class="muted" id="roomSub">${isGroup ? esc(group ? `You, ${group.members.join(', ')}` : 'Group') : friend?.username ? `@${esc(friend.username)}` : 'Friend'}</span></div>
      ${isGroup ? '' : `<span id="fpChip">${progressChip(friend?.progress)}</span>`}
      <button class="icon-btn" data-act="menu" aria-label="${isGroup ? 'Group options' : 'Conversation options'}">${icon('settings')}</button>
    </header>
    <div id="topic"></div>
    <div id="learn"></div>
    <div class="chat-controls">
      <button class="btn sm" type="button" id="explainSelected">${icon('search')}Explain selection</button>
      <span class="muted hide-sm">Select any words, or double-tap one. Tap a highlight to see what it is.</span>
    </div>
    <div id="inspectPanel" aria-live="polite"></div>
    <div class="convo chat" id="msgs" aria-live="polite"><p class="muted">Loading the conversation…</p></div>
    <div class="suggest" id="ideas"></div>
    <div class="chat-tools">
      <button class="btn sm" type="button" data-act="ideas">${icon('sparkle')}Reply ideas</button>
      <button class="btn sm" type="button" data-act="topic">${icon('target')}Suggest a topic</button>
      <button class="btn sm" type="button" data-act="share-words">${icon('book')}Share words</button>
      <span class="muted" id="coachNote"></span>
    </div>
    <form class="composer" id="composer">
      ${canListen() ? `<button type="button" class="icon-btn" data-act="mic" aria-label="Dictate in French">${icon('mic')}</button>` : ''}
      <textarea id="input" rows="1" maxlength="600" placeholder="Écris en français…" lang="fr" autocomplete="off"></textarea>
      <button class="btn primary send-btn" type="submit" id="send" aria-label="Send">${icon('send')}</button>
    </form>
  </div>`;

  const bind = async (root) => {
    await accountReady();
    if (!account.user) {
      root.querySelector('.chat-page').innerHTML = `<a href="#/chat?with=friends" class="back">${icon('back')}Chat</a><section class="card"><p>Log in to see this conversation.</p><a class="btn primary" href="#/account">Log in</a></section>`;
      return;
    }
    const msgs = root.querySelector('#msgs');
    const input = root.querySelector('#input');
    const panel = root.querySelector('#inspectPanel');
    let messages = [];
    let friendInfo = isGroup ? { name: title, members: [], owner: false } : { name: friend?.name || '…', username: friend?.username || null, photo: friend?.photo || null, readAt: 0, progress: friend?.progress || null };
    // Language tips: which messages have theirs open, and which one is being rewritten.
    const ui = { open: new Set(), editing: null };
    let since = 0;
    let loaded = false;
    let ended = false;
    let timer = null;
    let readUpTo = 0;
    let usedIdea = false;
    let coachOff = !(account.entitlement?.ai || state.settings.accessCode);
    let learnOpen = false;

    const autosize = (el) => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(180, el.scrollHeight)}px`;
    };
    const nearBottom = () => window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    const scroll = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));

    function paint({ stick = false } = {}) {
      const atEnd = stick || nearBottom();
      // A rewrite in progress survives the repaint: keep what was typed, and the cursor.
      const typing = msgs.querySelector('[data-edit-input]');
      const keep = typing && { focus: document.activeElement === typing, from: typing.selectionStart, to: typing.selectionEnd };
      if (typing && ui.editing) ui.editing.draft = typing.value;
      const lastMine = [...messages].reverse().find((m) => m.mine && !m.pending && m.kind !== 'event');
      // "Seen" under your latest message (in a group: by whom).
      const seenText = (m) => {
        if (m !== lastMine) return '';
        if (!isGroup) return friendInfo.readAt >= m.at ? 'Seen' : '';
        const by = (friendInfo.members || []).filter((x) => !x.me && x.readAt >= m.at).map((x) => x.name);
        return by.length ? `Seen by ${by.join(', ')}` : '';
      };
      if (!messages.some((m) => m.kind !== 'event')) msgs.innerHTML = `${withDayDividers(messages, (m) => messageHtml(m, friendInfo, { group: isGroup, ui }))}<p class="empty">Say bonjour to ${esc(isGroup ? 'everyone' : friendInfo.name)}! Write in French: the phrases you're learning will light up as you use them.</p>`;
      else msgs.innerHTML = withDayDividers(messages, (m) => messageHtml(m, friendInfo, { seen: seenText(m), group: isGroup, ui }));
      const box = msgs.querySelector('[data-edit-input]');
      if (box) {
        autosize(box);
        if (keep?.focus) (box.focus({ preventScroll: true }), box.setSelectionRange(keep.from, keep.to));
      }
      root.querySelector('#topic').innerHTML = topicHtml(messages, friendInfo.name);
      learnOpen = root.querySelector('.learn-strip')?.open || learnOpen;
      root.querySelector('#learn').innerHTML = learningHtml(learningSummary(messages), learnOpen);
      root.querySelector('#coachNote').textContent = coachOff ? 'Private tips need the AI coach (in your trial or plan).' : '';
      if (atEnd) scroll();
    }

    // Bring in what the server sent: new messages, and coaching added to existing ones.
    function absorb(list) {
      let changed = false;
      for (const m of list) {
        const i = messages.findIndex((x) => x.id === m.id);
        if (i < 0) {
          messages.push(m);
          changed = true;
        } else if ((m.updatedAt || 0) > (messages[i].updatedAt || 0)) {
          messages[i] = { ...m, coaching: messages[i].coaching && !m.coach?.feedback };
          changed = true;
        }
      }
      if (changed) messages.sort((a, b) => a.at - b.at);
      return changed;
    }

    async function poll() {
      clearTimeout(timer);
      if (!root.isConnected || ended) return;
      if (document.visibilityState !== 'visible') {
        timer = setTimeout(poll, POLL_SLOW);
        return;
      }
      try {
        const data = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}?${since ? `since=${since}` : 'read=1'}&today=${today()}`, { method: 'GET' });
        if (!root.isConnected) return;
        const info = isGroup ? data.group : data.friend;
        const nameChanged = info.name !== friendInfo.name || (!isGroup && (info.photo !== friendInfo.photo || info.username !== friendInfo.username));
        const seenChanged = isGroup ? JSON.stringify(info.members) !== JSON.stringify(friendInfo.members) : info.readAt !== friendInfo.readAt;
        if (!isGroup && JSON.stringify(info.progress || null) !== JSON.stringify(friendInfo.progress || null)) root.querySelector('#fpChip').innerHTML = progressChip(info.progress);
        if (isGroup && seenChanged) root.querySelector('#roomSub').textContent = groupSub(info.members);
        friendInfo = info;
        // Ask again from a little before "now", so a message saved while we were reading isn't missed.
        since = Math.max(1, data.now - 15_000);
        const changed = absorb(data.messages);
        if (!loaded || changed || nameChanged || seenChanged) {
          paint({ stick: !loaded });
          if (nameChanged) {
            root.querySelector('#friendName').textContent = friendInfo.name;
            root.querySelector('#roomHead .avatar').outerHTML = isGroup ? groupAvatar(friendInfo.name) : avatar(friendInfo);
            if (!isGroup) root.querySelector('#roomSub').textContent = friendInfo.username ? `@${friendInfo.username}` : 'Friend';
          }
        }
        loaded = true;
        const newest = messages.filter((m) => !m.mine).reduce((t, m) => Math.max(t, m.at), 0);
        if (newest > Math.max(readUpTo, data.readAt || 0)) {
          readUpTo = newest;
          socialApi(`/api/rooms/${encodeURIComponent(roomId)}/read`).then(() => refreshFriends()).catch(() => {});
        }
        timer = setTimeout(poll, POLL);
      } catch (err) {
        if (err.code === 'no-room' || err.status === 404) {
          ended = true;
          msgs.innerHTML = `<p class="empty">${isGroup ? 'You’re not in this group any more.' : 'This conversation has ended.'}</p>`;
          root.querySelector('#composer')?.remove();
          refreshFriends();
          return;
        }
        if (!loaded) msgs.innerHTML = `<p class="empty">${esc(socialError(err))}</p>`;
        timer = setTimeout(poll, POLL_SLOW);
      }
    }
    poll();
    const onVisible = () => {
      if (!root.isConnected) return document.removeEventListener('visibilitychange', onVisible);
      if (document.visibilityState === 'visible') poll();
    };
    document.addEventListener('visibilitychange', onVisible);

    async function coach(m) {
      if (coachOff) return;
      m.coaching = true;
      paint();
      try {
        const res = await post('/api/rooms/coach', { room: roomId, message: m.id, earnedToday: chatXpToday() }, { quiet: true });
        const i = messages.findIndex((x) => x.id === m.id);
        if (i >= 0) messages[i] = res.message;
        if (res.gained > 0) addChatXp(res.gained);
        for (const e of res.message.coach?.evidence || []) recordEvidence(state, e.id, e.kind);
        save();
      } catch (err) {
        m.coaching = false;
        if (['login', 'trial-ended', 'daily-limit', 'budget', 'off', 'code', 'verify'].includes(err.code)) coachOff = true;
      }
      if (root.isConnected) paint();
    }

    root.querySelector('#composer').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || ended) return;
      input.value = '';
      input.style.height = 'auto';
      const temp = { id: `tmp.${Date.now()}`, mine: true, kind: 'text', text, at: Date.now(), pending: true, coach: null };
      messages.push(temp);
      root.querySelector('#ideas').innerHTML = '';
      paint({ stick: true });
      try {
        const res = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/messages`, { body: { text, usedIdea, earnedToday: chatXpToday() } });
        usedIdea = false;
        messages = messages.filter((m) => m !== temp);
        absorb([res.message]);
        recordVocab(text, 'u', Date.now(), { saveNow: false });
        addChatXp(res.message.coach?.xp || 0); // saves
        paint({ stick: true });
        coach(messages.find((m) => m.id === res.message.id));
      } catch (err) {
        messages = messages.filter((m) => m !== temp);
        input.value = text;
        paint();
        toast(socialError(err));
      }
    });

    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(140, input.scrollHeight)}px`;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        root.querySelector('#composer').requestSubmit();
      }
    });

    // Explain any words you select, in either person's messages.
    let selected = null;
    const capture = () => {
      const sel = window.getSelection();
      const el = sel?.anchorNode?.parentElement?.closest('[data-inspect]');
      const text = sel?.toString().replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (el && root.contains(el) && text && el.dataset.inspect.includes(text)) selected = { text, context: el.dataset.inspect };
      return selected;
    };
    let explainId = 0;
    async function explain() {
      const pick = capture();
      if (!pick) return toast('Select a word or phrase in a message first.');
      const n = ++explainId;
      panel.innerHTML = '<p class="muted">Explaining…</p>';
      try {
        const r = await post('/api/explain', pick);
        if (n !== explainId) return;
        recordEvidence(state, r.skill, 'seen');
        save();
        panel.innerHTML = `<div class="card"><strong lang="fr">${esc(pick.text)}</strong><p>${esc(r.meaning)}</p><p>${esc(r.why)}</p><p lang="fr">${fr(r.example)}</p><button class="btn sm" data-act="close-explain">Close</button></div>`;
      } catch (err) {
        if (n === explainId) panel.textContent = err.message;
      }
    }
    msgs.addEventListener('mouseup', capture);
    msgs.addEventListener('touchend', () => setTimeout(capture, 0));
    msgs.addEventListener('dblclick', (e) => {
      if (e.target.closest('mark')) return;
      capture();
      if (selected) explain();
    });
    root.querySelector('#explainSelected').addEventListener('pointerdown', capture);
    root.querySelector('#explainSelected').addEventListener('click', explain);

    // Tap a highlight: what it is, and keep it.
    on(msgs, 'click', 'mark[data-hl]', (el) => {
      if (window.getSelection()?.toString()) return;
      const f = FN_BY_ID.get(el.dataset.fn);
      const id = el.dataset.id;
      const sp = id ? findSpans(el.closest('[data-inspect]').dataset.inspect).find((s) => s.id === id) : null;
      const inReviews = id && (state.cards[id] || sp?.kind === 'notebook');
      sheet(`<section class="hl-sheet">
        ${f ? `<span class="chip fn sm" style="${hueStyle(f.hue)}">${esc(f.name)}</span>` : ''}
        <h2 lang="fr">${fr(sp?.fr?.split(' / ')[0] || el.textContent)}</h2>
        ${sp?.en ? `<p>${esc(sp.en)}</p>` : ''}
        ${f ? `<p class="muted">${esc(f.what)}</p>` : ''}
        <div class="row-actions">
          ${playBtn(sp?.fr?.split(' / ')[0] || el.textContent)}
          ${id && sp?.kind === 'course' ? `<button class="btn primary" data-hl-add="${esc(id)}"${inReviews ? ' disabled' : ''}>${inReviews ? `${icon('check')}In your reviews` : `${icon('plus')}Add to reviews`}</button>` : ''}
          ${f ? `<a class="btn" href="#/move/${esc(f.id)}" data-close>More like this</a>` : ''}
        </div>
      </section>`, {
        onMount: (s) =>
          s.querySelector('[data-hl-add]')?.addEventListener('click', (b) => {
            addToReviews(id);
            b.currentTarget.disabled = true;
            b.currentTarget.innerHTML = `${icon('check')}In your reviews`;
          }),
      });
    });

    function addToReviews(id) {
      if (!state.cards[id]) {
        state.cards[id] = newCard(id);
        save();
        toast('Added: it will come up in your next review.');
      }
      paint();
    }

    on(root, 'click', '[data-add]', (el) => addToReviews(el.dataset.add));

    // --- Language tips: open one, close it, keep a phrase, rewrite your message ----------------------
    const find = (id) => messages.find((x) => x.id === id);
    const focusTip = (id) => requestAnimationFrame(() => msgs.querySelector(`[data-tip="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
    const toggleTip = (id, show) => {
      if (show ?? !ui.open.has(id)) ui.open.add(id);
      else ui.open.delete(id);
      paint();
      focusTip(id);
    };
    on(msgs, 'click', '[data-tip]', (el) => {
      if (ui.editing?.id === el.dataset.tip) return; // the panel is part of the rewrite
      toggleTip(el.dataset.tip);
    });
    on(msgs, 'click', '[data-tip-close]', (el) => toggleTip(el.dataset.tipClose, false));
    on(msgs, 'click', '[data-tip-save]', (el) => {
      const [id, what] = el.dataset.tipSave.split(':');
      const m = find(id);
      const text = what === 'upgrade' ? m?.coach?.upgrade?.better : m?.coach?.feedback?.natural;
      if (!text) return;
      addToNotebook({ fr: text, en: '', source: `A language tip in ${isGroup ? `the group “${friendInfo.name}”` : `your chat with ${friendInfo.name}`}` });
      el.innerHTML = icon('check');
      el.disabled = true;
      toast('Saved to your notebook.');
    });

    on(msgs, 'click', '[data-tip-edit]', (el) => {
      const m = find(el.dataset.tipEdit);
      if (!m || !m.mine) return;
      ui.editing = { id: m.id, draft: m.text, busy: false };
      paint();
      const box = msgs.querySelector('[data-edit-input]');
      box?.focus({ preventScroll: true });
      box?.setSelectionRange(box.value.length, box.value.length);
    });
    on(msgs, 'click', '[data-edit-cancel]', () => {
      ui.editing = null;
      paint();
    });
    on(msgs, 'click', '[data-edit-use]', (el) => {
      const natural = find(el.dataset.editUse)?.coach?.feedback?.natural;
      const box = msgs.querySelector('[data-edit-input]');
      if (!natural || !ui.editing || !box) return;
      box.value = natural; // paint() keeps what is in the box, so put it there as well
      ui.editing.draft = natural;
      autosize(box);
      box.focus({ preventScroll: true });
      box.setSelectionRange(natural.length, natural.length);
    });
    msgs.addEventListener('input', (e) => {
      if (!e.target.matches('[data-edit-input]') || !ui.editing) return;
      ui.editing.draft = e.target.value;
      autosize(e.target);
    });
    msgs.addEventListener('keydown', (e) => {
      if (!e.target.matches?.('[data-edit-input]')) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        e.target.form.requestSubmit();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        ui.editing = null;
        paint();
      }
    });
    msgs.addEventListener('submit', (e) => {
      const form = e.target.closest?.('[data-edit-form]');
      if (!form) return;
      e.preventDefault();
      saveEdit(form.dataset.editForm);
    });

    // Rewrite a message: the server keeps the first version (both of you can read it), then the coach
    // looks at the new words.
    async function saveEdit(id) {
      const m = find(id);
      const ed = ui.editing;
      if (!m || !ed || ed.busy) return;
      const box = msgs.querySelector('[data-edit-input]');
      const text = (box ? box.value : ed.draft).trim();
      if (!text) return toast('Write something first.');
      if (text === m.text) {
        ui.editing = null;
        return paint();
      }
      ed.draft = text;
      ed.busy = true;
      paint();
      try {
        const res = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/edit`, { body: { message: id, text } });
        ui.editing = null;
        ui.open.delete(id);
        const i = messages.findIndex((x) => x.id === id);
        if (i >= 0) messages[i] = res.message;
        recordVocab(text, 'u', Date.now(), { saveNow: false });
        save();
        paint();
        toast('Message updated. Your friend can still read the original.');
        if (i >= 0) coach(messages[i]);
      } catch (err) {
        ed.busy = false;
        toast(socialError(err));
        if (root.isConnected) paint();
      }
    }

    // Words a friend shared: add them to your notebook, or see the whole list.
    const fromOf = (m) => (isGroup ? m.by || 'a friend' : friendInfo.name);
    on(msgs, 'click', '[data-ws-add]', (el) => {
      const m = messages.find((x) => x.id === el.dataset.wsAdd);
      if (m) addSharedWords(m.words, fromOf(m));
      paint();
    });
    on(msgs, 'click', '[data-ws-all]', (el) => {
      const m = messages.find((x) => x.id === el.dataset.wsAll);
      if (m) openWordShare(m, fromOf(m), () => paint());
    });

    on(root, 'click', '[data-act]', async (el) => {
      const act = el.dataset.act;
      if (act === 'close-explain') {
        explainId++;
        panel.innerHTML = '';
        selected = null;
      }
      if (act === 'use') {
        usedIdea = true;
        input.value = el.dataset.text;
        input.focus();
      }
      if (act === 'mic') dictate(el, input);
      if (act === 'ideas') {
        const box = root.querySelector('#ideas');
        if (!messages.some((m) => m.kind === 'text' || m.kind === 'topic')) return toast('Start the conversation first: say bonjour!');
        box.innerHTML = '<p class="muted">Thinking of ideas…</p>';
        try {
          const res = await post('/api/rooms/ideas', { room: roomId });
          box.innerHTML = ideasHtml(res.suggestions);
        } catch (err) {
          box.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
        }
      }
      if (act === 'topic') openTopics();
      if (act === 'menu') {
        if (isGroup)
          groupMenu(roomId, friendInfo, {
            onChange: () => ((since = Math.max(1, since - 60_000)), poll()),
            onLeft: () => ((ended = true), (location.hash = '#/chat?with=friends')),
          });
        else openMenu();
      }
      if (act === 'progress') openProgressPanel(friendInfo, friendInfo.progress, roomId);
      if (act === 'share-words') shareWordsSheet({ to: { room: roomId, name: friendInfo.name }, onSent: (m) => (absorb([m]), paint({ stick: true })) });
    });

    function openTopics() {
      const picks = [...SPEAKING_PROMPTS].sort(() => Math.random() - 0.5).slice(0, 5);
      sheet(`<h3>Suggest a topic</h3><p class="muted">Pick one, or write your own. Each comes with phrases to try.</p>
        <div class="list">${picks.map((p) => `<button class="list-row" data-topic="${esc(p.fr)}"><div><strong lang="fr">${fr(p.fr)}</strong><span>${esc(p.en)}</span></div>${icon('next', 'chev')}</button>`).join('')}</div>
        <form class="settings" id="ownTopic"><label>Your own<span class="inline-field"><input name="t" maxlength="200" placeholder="Les vacances, un film, ton boulot…" lang="fr" autocomplete="off" required><button class="btn primary" type="submit">Suggest</button></span></label></form>`, {
        onMount: (s, close) => {
          const send = async (text) => {
            try {
              const res = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/messages`, { body: { kind: 'topic', text } });
              absorb([res.message]);
              close();
              paint({ stick: true });
            } catch (err) {
              toast(socialError(err));
            }
          };
          on(s, 'click', '[data-topic]', (b) => send(b.dataset.topic));
          s.querySelector('#ownTopic').addEventListener('submit', (e) => {
            e.preventDefault();
            send(new FormData(e.target).get('t'));
          });
        },
      });
    }

    function openMenu() {
      sheet(`<h3>${esc(friendInfo.name)}</h3>
        <p class="muted">${social.me?.shareTips === false ? `Your tips and XP are private. ${esc(friendInfo.name)} sees your messages and the moves highlighted in them.` : `Your XP is private. ${esc(friendInfo.name)} sees your messages, the moves highlighted in them and the language tips on them (you can turn that off in Chat → Friends).`}</p>
        <div class="list">
          <button class="list-row" data-m="remove"><div><strong>Remove friend</strong><span>Deletes this conversation for both of you.</span></div></button>
          <button class="list-row danger" data-m="block"><div><strong>Remove and block</strong><span>They also can't add you again from an old link.</span></div></button>
        </div>`, {
        onMount: (s, close) =>
          on(s, 'click', '[data-m]', async (b) => {
            const block = b.dataset.m === 'block';
            if (!confirm(block ? `Remove and block ${friendInfo.name}?` : `Remove ${friendInfo.name}? The conversation is deleted for both of you.`)) return;
            try {
              await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/remove`, { body: { block } });
              close();
              ended = true;
              await refreshFriends();
              toast(block ? 'Removed and blocked.' : 'Removed.');
              location.hash = '#/chat?with=friends';
            } catch (err) {
              toast(socialError(err));
            }
          }),
      });
    }
  };
  return { html, bind };
}
