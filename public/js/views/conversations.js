// Library → Conversations: every AI conversation you've had (AI partners and placement
// conversations), with the XP each message earned. Chats with friends live in Chat → Friends.

import { chatTheme, ownedThemes } from '../rewards.js';
import { SCENARIO_BY_ID } from '../data/scenarios.js';
import { state, save } from '../store.js';
import { esc, icon, hueStyle, plural, toast } from '../ui.js';
import { messagesHtml, roomMessages } from './coach.js';
import { bindMessageTools } from './message.js';
import { avatar } from '../avatars.js';

const userCount = (msgs) => msgs.filter((m) => m.role === 'user').length;
const lastAt = (c) => c.updatedAt || c.endedAt || c.at || c.startedAt || 0;

// All conversations, newest activity first. Pure apart from reading state.
export function allConversations(st = state) {
  const live = Object.entries(st.chats || {})
    .filter(([, c]) => c?.messages?.some((m) => m.role === 'user'))
    .map(([scenario, c]) => ({ kind: 'chat', live: true, id: `live.${scenario}`, scenario, messages: c.messages, xp: c.xp || 0, done: !!c.done, startedAt: c.startedAt, updatedAt: c.updatedAt }));
  const past = (st.conversations || []).map((c) => ({ kind: 'chat', ...c }));
  const placements = (st.placements || []).map((p) => ({ kind: 'placement', id: p.id, topic: p.topic, messages: p.messages, xp: p.xp || 0, at: p.at, level: p.report?.level, minutes: p.minutes }));
  return [...live, ...past, ...placements].sort((a, b) => lastAt(b) - lastAt(a));
}

const when = (t) => (t ? new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short' }) : '');

function row(c) {
  if (c.kind === 'placement') {
    return `<a class="list-row convo-row" href="#/placement/${esc(c.id)}" data-kind="placement">
      <span class="lvl-mini">${esc(c.level || '…')}</span>
      <div><strong>Placement · ${esc(c.topic)}</strong><span>${when(c.at)} · ${plural(userCount(c.messages), 'message')} · ${c.minutes} min</span></div>
      ${c.xp ? `<span class="pill">+${c.xp} xp</span>` : ''}
    </a>`;
  }
  const s = SCENARIO_BY_ID.get(c.scenario);
  return `<a class="list-row convo-row" href="#/conversation/${esc(c.id)}" data-kind="chat">
    ${avatar(s?.id, { name: s?.name || '?', hue: s?.hue ?? 230, size: 'sm' })}
    <div><strong>${esc(s?.name || 'Chat')} · ${esc(s?.role || '')}</strong><span>${when(lastAt(c))} · ${plural(userCount(c.messages), 'message')}${c.live ? ' · in progress' : ''}${c.done ? ' · mission done' : ''}</span></div>
    ${c.xp ? `<span class="pill">+${c.xp} xp</span>` : ''}
  </a>`;
}

export function conversationsHtml() {
  const all = allConversations();
  const xp = all.reduce((n, c) => n + (c.xp || 0), 0);
  const msgs = all.reduce((n, c) => n + userCount(c.messages), 0);
  return `
  <p class="lede">Your conversations with the AI partners and your placement chats, kept here to reread (chats with friends are in Chat → Friends). Texting earns XP for effort and quality: real sentences, natural French, new moves and patterns used on your own. Very short, repeated or copied messages earn little or nothing.</p>
  ${
    all.length
      ? `<div class="convo-stats"><div><strong>${all.length}</strong><span>conversations</span></div><div><strong>${msgs}</strong><span>messages sent</span></div><div><strong>${xp}</strong><span>xp from talking</span></div></div>
        <div class="tabs" role="tablist" id="convoFilter"><button class="tab active" data-f="all">All</button><button class="tab" data-f="chat">AI partners</button><button class="tab" data-f="placement">Placements</button></div>
        <div class="list" id="convoList">${all.map(row).join('')}</div>`
      : `<div class="card empty-card"><p>No conversations yet.</p><div class="row-actions"><a class="btn go" href="#/placement">${icon('go')}Placement conversation</a><a class="btn" href="#/chat?with=ai">Talk to an AI partner</a></div></div>`
  }`;
}

export function bindConversations(root) {
  const bar = root.querySelector('#convoFilter');
  if (!bar) return;
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    bar.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === b));
    root.querySelectorAll('#convoList .convo-row').forEach((r) => (r.hidden = b.dataset.f !== 'all' && r.dataset.kind !== b.dataset.f));
  });
}

export function renderConversation(id) {
  const c = allConversations().find((x) => x.id === id);
  if (!c || c.kind !== 'chat') return { html: '' };
  const s = SCENARIO_BY_ID.get(c.scenario);
  if (!s) return { html: '' };
  const html = `
  <a href="#/library/conversations" class="back">${icon('back')}Conversations</a>
  <header class="chat-head" style="${hueStyle(s.hue)}">
    ${avatar(s.id, { name: s.name, hue: s.hue })}
    <div><h1>${esc(s.name)}</h1><span class="muted">AI partner · ${esc(s.role)} · ${when(c.startedAt)} · ${plural(userCount(c.messages), 'message')}${c.xp ? ` · +${c.xp} xp` : ''}</span></div>
  </header>
  <div class="row-actions">
    ${c.live ? `<a class="btn primary" href="#/coach/chat/${esc(s.id)}">${icon('coach')}Continue</a>` : `<a class="btn" href="#/coach/chat/${esc(s.id)}">New chat with ${esc(s.name)}</a><button class="btn danger" data-act="delete">${icon('trash')}Delete</button>`}
  </div>
  <p class="hint">Tap a message's XP to see why it earned what it did.</p>
  <div class="convo chat adaptive-chat theme-${chatTheme(state)} transcript-view">${messagesHtml(s, { messages: c.messages, id: c.id })}</div>`;
  const bind = (root) => {
    const ui = { open: new Set(), editing: null };
    const box = root.querySelector('.transcript-view');
    const paint = () => (box.innerHTML = messagesHtml(s, { messages: c.messages, id: c.id }, { ui }));
    bindMessageTools(root, box, { ui, find: (mid) => roomMessages(s, { messages: c.messages, id: c.id }).find((m) => m.id === mid), paint, source: `your chat with ${s.name}` });
    root.addEventListener('click', (e) => {
      const chip = e.target.closest('.xp-chip');
      if (chip) chip.classList.toggle('open');
      if (e.target.closest('[data-act="delete"]')) {
        state.conversations = (state.conversations || []).filter((x) => x.id !== id);
        save();
        toast('Conversation deleted.');
        location.hash = '#/library/conversations';
      }
    });
  };
  return { html, bind };
}

