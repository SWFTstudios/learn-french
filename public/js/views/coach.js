// The AI coach: conversation partners with missions, "say it naturally",
// the pattern spotter, and speaking prompts (which work without AI too).

import { recordEvidence, priorityIds } from '../adaptive.js';
import { SCENARIOS, SCENARIO_BY_ID } from '../data/scenarios.js';
import { SPEAKING_PROMPTS } from '../data/prompts.js';
import { FN_BY_ID, REGISTERS } from '../data/functions.js';
import { state, save, addXp, addToNotebook, addChatXp, chatXpToday, archiveChat } from '../store.js';
import { messageXp, movesOf } from '../xp.js';
import { aiStatus, post } from '../api.js';
import { maybeGenerateScene } from '../custom-scenes.js';
import { speak, canListen, listen } from '../speech.js';
import { recordVocab } from '../vocab.js';
import { normalize } from '../answer.js';
import { avatar } from '../avatars.js';
import { esc, fr, on, icon, fnChip, regBadge, playBtn, hueStyle, toast, plural } from '../ui.js';
import { social } from '../social.js';

const statusBanner = () => `<div id="aiStatus"></div>`;

async function fillStatus(root) {
  const el = root.querySelector('#aiStatus');
  if (!el) return;
  const s = await aiStatus();
  if (s.offline) el.innerHTML = `<div class="banner">${icon('globe')}<span>You're offline. The AI coach needs a connection; speaking prompts still work.</span></div>`;
  else if (!s.ai) el.innerHTML = `<div class="banner">${icon('coach')}<span>The AI coach is switched off on this server. Add an Anthropic API key to the Worker to turn it on (see the README). Speaking prompts still work without it.</span></div>`;
  else if (s.code && !state.settings.accessCode) el.innerHTML = `<div class="banner">${icon('settings')}<span>This coach is protected. <a href="#/settings">Enter your access code in Settings</a>.</span></div>`;
}

const saveBtn = (frText, en = '', fn = '', context = '') =>
  `<button class="icon-btn" data-save="${esc(frText)}" data-en="${esc(en)}" data-fn="${esc(fn)}" data-ctx="${esc(context)}" aria-label="Save to notebook" title="Save to notebook">${icon('bookmark')}</button>`;

function bindSave(root, source) {
  on(root, 'click', '[data-save]', (el) => {
    addToNotebook({ fr: el.dataset.save, en: el.dataset.en, fn: FN_BY_ID.has(el.dataset.fn) && el.dataset.fn !== 'spoken' ? el.dataset.fn : '', context: el.dataset.ctx, source });
    el.classList.add('saved');
    el.innerHTML = icon('check');
    toast('Saved to your notebook.');
  });
}

export function renderCoach() {
  const html = `
  <header class="page-head">
    <h1>Coach</h1>
    <p class="lede">Talk it out. Get gentle help.</p>
  </header>
  ${statusBanner()}
  <a class="hero hero-coach friends-hero" href="#/friends">
    <div class="hero-row">
      <div class="hero-text">
        <span class="hero-label">Real people</span>
        <span class="hero-title sm">Talk with friends${social.unread ? ` <b class="badge">${social.unread}</b>` : ''}</span>
        <span class="hero-sub">${social.friends.length ? `${plural(social.friends.length, 'friend')} · the phrases you're learning light up as you chat` : 'Invite someone and text in French, with the coach by your side'}</span>
      </div>
      ${icon('next', 'chev')}
    </div>
  </a>
  <h2 class="section-title">Talk to someone</h2>
  <div class="partners" role="list">
    ${SCENARIOS.map((s) => {
      const chat = state.chats[s.id];
      const status = chat?.done ? `${icon('check')}Mission done` : chat?.messages?.length > 1 ? `${icon('go')}Continue` : `${icon('go')}Start`;
      return `<a class="partner-card" role="listitem" href="#/coach/chat/${s.id}" style="${hueStyle(s.hue)}">
        ${avatar(s.id, { name: s.name, hue: s.hue })}
        <strong>${esc(s.name)}</strong>
        <span class="partner-role">${esc(s.role)}</span>
        <span class="partner-go">${status}</span>
      </a>`;
    }).join('')}
  </div>
  <h2 class="section-title">Tools</h2>
  <div class="tools">
    <a class="row-card" href="#/coach/prompts"><span><strong>Speaking prompts</strong><span>Talk for 2 minutes</span></span></a>
    <a class="row-card" href="#/coach/say"><span><strong>Say it naturally</strong><span>Type it, get it natural</span></span></a>
    <a class="row-card" href="#/coach/spot"><span><strong>Pattern spotter</strong><span>Find the moves in any text</span></span></a>
    <a class="row-card glow-teal" href="#/placement"><span><strong>Find your level</strong><span>A 5-minute chat</span></span></a>
  </div>`;
  return { html, bind: fillStatus };
}

// --- Chat --------------------------------------------------------------------------

function chatOf(s) {
  if (!state.chats[s.id]?.messages?.length) state.chats[s.id] = { messages: [{ role: 'assistant', text: s.opener.fr, en: s.opener.en }], done: false };
  const chat = state.chats[s.id];
  chat.id ||= `chat.${Date.now().toString(36)}`;
  chat.startedAt ||= Date.now();
  chat.xp ||= 0;
  return chat;
}

export function feedbackHtml(fb) {
  if (!fb) return '';
  const v = fb.feedback?.verdict;
  const label = v === 'great' ? 'Natural!' : v === 'ok' ? 'More natural:' : 'Correction:';
  return `<details class="fb-card ${v}"><summary>${v === 'great' ? 'Natural · feedback' : 'Language tip · tap to expand'}</summary>
    <div class="fb-row"><span class="fb-verdict">${v === 'great' ? icon('check') : icon('sparkle')}${label}</span>${fb.feedback?.natural ? `<span class="fb-natural">${fr(fb.feedback.natural)}</span>${playBtn(fb.feedback.natural)}${saveBtn(fb.feedback.natural, '', '', '')}` : ''}</div>
    ${fb.feedback?.note ? `<p>${esc(fb.feedback.note)}</p>` : ''}
    ${fb.moves_used?.length ? `<div class="fb-moves"><span class="muted">Moves you used:</span>${fb.moves_used.map((m) => (FN_BY_ID.has(m.fn) ? `<span class="chip fn sm" style="${hueStyle(FN_BY_ID.get(m.fn).hue)}">${fr(m.text)}</span>` : '')).join('')}</div>` : ''}
    ${fb.upgrade?.better ? `<p class="fb-up">${icon('sparkle')}<span>Upgrade: <span class="strike">${fr(fb.upgrade.plain)}</span> → <strong>${fr(fb.upgrade.better)}</strong>${fb.upgrade.why ? ` · ${esc(fb.upgrade.why)}` : ''}</span>${saveBtn(fb.upgrade.better, '', '', '')}</p>` : ''}
  </details>`;
}

export const xpChip = (m) => (m.xp != null ? `<span class="xp-chip${m.xp ? '' : ' zero'}" title="${esc((m.xpWhy || []).join(' · '))}">${m.xp ? `+${m.xp} xp` : '0 xp'}<span class="xp-why">${esc((m.xpWhy || []).join(' · '))}</span></span>` : '');

export function messagesHtml(s, chat) {
  return chat.messages
    .map((m) =>
      m.role === 'assistant'
        ? `<div class="msg a">${avatar(s.id, { name: s.name, hue: s.hue, size: 'sm' })}<div class="bubble" data-act="en"><div class="fr-line inspectable" data-inspect="${esc(m.text)}" tabindex="0">${fr(m.text)}</div>${m.en ? `<div class="en-line">${esc(m.en)}</div>` : ''}</div>${playBtn(m.text)}</div>`
        : `<div class="msg b"><div class="bubble"><div class="fr-line inspectable" data-inspect="${esc(m.text)}" tabindex="0">${fr(m.text)}</div></div></div>${xpChip(m)}${feedbackHtml(m.fb)}`,
    )
    .join('');
}

export function renderChat(id) {
  const s = SCENARIO_BY_ID.get(id);
  if (!s) return { html: '' };
  const chat = chatOf(s);
  const last = [...chat.messages].reverse().find((m) => m.role === 'user' && m.suggestions);
  const html = `
  <div class="chat-page adaptive-chat theme-${state.settings.chatTheme==='green'?'green':'blue'}">
    <a href="#/coach" class="back">${icon('back')}Coach</a>
    <header class="chat-head" style="${hueStyle(s.hue)}">
      ${avatar(s.id, { name: s.name, hue: s.hue })}
      <div><h1>${esc(s.name)}</h1><span class="muted">${esc(s.role)} · ${s.tu ? 'tu' : 'vous'}</span></div>
      <button class="btn sm" data-act="restart">Start over</button>
    </header>
    ${s.mission ? `<div class="mission${chat.done ? ' done' : ''}" id="mission">${icon(chat.done ? 'check' : 'target')}<div><strong>${chat.done ? 'Mission complete!' : 'Your mission'}</strong><p>${esc(s.mission)}</p><div class="chips">${s.targets.map((f) => `<a class="chip fn sm" style="${hueStyle(FN_BY_ID.get(f).hue)}" href="#/move/${f}">${esc(FN_BY_ID.get(f).name)}</a>`).join('')}</div></div></div>` : ''}
    ${statusBanner()}
    <div class="chat-controls">
      <button class="btn sm" type="button" id="explainSelected">${icon('search')}Explain selection</button>
      <span class="muted hide-sm">Select any words, or double-tap one.</span>
      <label class="chat-theme"><span class="sr-only">Bubble colour</span><select id="chatTheme" aria-label="Bubble colour"><option value="blue" ${state.settings.chatTheme !== 'green' ? 'selected' : ''}>Klein</option><option value="green" ${state.settings.chatTheme === 'green' ? 'selected' : ''}>Menthe</option></select></label>
    </div>
    <div id="inspectPanel" aria-live="polite"></div>
    <div class="convo chat" id="msgs">${messagesHtml(s, chat)}</div>
    <div id="challenge" aria-live="polite">${challengeHtml(chat)}</div>
    <details class="chat-ideas"><summary>Reply ideas (optional)</summary><div class="suggest" id="suggest">${last?.suggestions ? suggestionsHtml(last.suggestions) : ''}</div></details>
    <form class="composer" id="composer">
      ${canListen() ? `<button type="button" class="icon-btn" data-act="mic" aria-label="Dictate in French">${icon('mic')}</button>` : ''}
      <textarea id="input" rows="1" maxlength="600" placeholder="Écris en français…" lang="fr" autocomplete="off"></textarea>
      <button class="btn primary" type="submit" id="send">Send</button>
    </form>
  </div>`;

  const bind = (root) => {
    fillStatus(root);
    bindSave(root, `Chat with ${s.name}`);
    const msgs = root.querySelector('#msgs');
    const input = root.querySelector('#input');
    let usedHint = false;
    const challengeBox = root.querySelector('#challenge');
    const panel = root.querySelector('#inspectPanel');
    const theme = root.querySelector('#chatTheme');
    theme.addEventListener('change',()=>{state.settings.chatTheme=theme.value;root.querySelector('.adaptive-chat').classList.toggle('theme-green',theme.value==='green');root.querySelector('.adaptive-chat').classList.toggle('theme-blue',theme.value==='blue');save();});
    let selected = null;
    const capture = ()=>{const sel=window.getSelection();const el=sel?.anchorNode?.parentElement?.closest('[data-inspect]');const text=sel?.toString().replace(/[\u202f\u00a0]/g,' ').replace(/\s+/g,' ').trim();if(el && root.contains(el) && text && el.dataset.inspect.includes(text))selected={text,context:el.dataset.inspect};return selected;};
    let requestId=0;
    async function explain(){const pick=capture();if(!pick){toast('Select a word or phrase in a message first.');return;}const n=++requestId;panel.innerHTML='<p class="muted">Explaining…</p>';try{const r=await post('/api/explain',pick);if(n!==requestId)return;recordEvidence(state,r.skill,'help');usedHint=true;save();panel.innerHTML=`<div class="card"><strong>${esc(pick.text)}</strong><p>${esc(r.meaning)}</p><p>${esc(r.why)}</p><p lang="fr">${fr(r.example)}</p>${saveBtn(pick.text,r.meaning,'',pick.context)}<button class="btn sm" data-act="close-explain">Close</button></div>`;}catch(e){if(n===requestId)panel.textContent=e.message;}}
    msgs.addEventListener('mouseup',capture);msgs.addEventListener('touchend',()=>setTimeout(capture,0));
    root.querySelector('#explainSelected').addEventListener('pointerdown',capture);root.querySelector('#explainSelected').addEventListener('click',explain);
    const scroll = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
    scroll();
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

    let busy = false;
    root.querySelector('#composer').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || busy) return;
      busy = true;
      input.value = '';
      input.style.height = 'auto';
      chat.messages.push({ role: 'user', text });
      recordVocab(text, 'u', Date.now(), { saveNow: false });
      save();
      msgs.innerHTML = messagesHtml(s, chat) + `<div class="msg a typing">${avatar(s.id, { name: s.name, hue: s.hue, size: 'sm' })}<div class="bubble"><span class="dots"><i></i><i></i><i></i></span></div></div>`;
      root.querySelector('#suggest').innerHTML = '';
      scroll();
      try {
        const res = await post('/api/chat', { scenario: s.id, priorities: priorityIds(state), messages: chat.messages.slice(1).map((m) => ({ role: m.role, text: m.text })) });
        const mine = chat.messages[chat.messages.length - 1];
        mine.fb = { feedback: res.feedback, moves_used: res.moves_used, upgrade: res.upgrade };
        mine.suggestions = res.suggestions;
        const evidence = res.evidence || [];
        const mineIdx = chat.messages.length - 1;
        const earlier = chat.messages.slice(0, mineIdx);
        const offered = [...earlier].reverse().find((m) => m.role === 'user' && m.suggestions)?.suggestions?.map((x) => x.fr) || [];
        const score = messageXp({
          text,
          previous: earlier.filter((m) => m.role === 'user').map((m) => m.text),
          feedback: res.feedback,
          moves: (res.moves_used || []).map((x) => x.fn),
          movesSoFar: movesOf(earlier),
          evidence: usedHint ? [] : evidence,
          suggestions: offered,
          earnedToday: chatXpToday(),
        });
        mine.xp = score.xp;
        mine.xpWhy = score.reasons;
        for(const e of evidence) recordEvidence(state,e.id,e.kind==='independent' && usedHint?'help':e.kind);
        if(chat.challenge?.accepted && evidence.some(e=>e.id===chat.challenge.id && e.kind==='independent') && !usedHint){addChatXp(10);chat.xp+=10;toast('Challenge complete! +10 XP');delete chat.challenge;}
        chat.turns=(chat.turns||0)+1;
        if(!chat.challenge && res.challenge && chat.turns%3===1) chat.challenge={...res.challenge,accepted:false};
        usedHint=false;
        challengeBox.innerHTML=challengeHtml(chat);
        chat.messages.push({ role: 'assistant', text: res.reply, en: res.translation });
        addChatXp(score.xp);
        chat.xp += score.xp;
        chat.updatedAt = Date.now();
        if (res.mission_complete && !chat.done) {
          chat.done = true;
          addChatXp(10);
          chat.xp += 10;
          toast('Mission complete! +10 xp');
          const m = root.querySelector('#mission');
          if (m) {
            m.classList.add('done');
            m.querySelector('strong').textContent = 'Mission complete!';
          }
        }
        save();
        // A finished mission, or a few turns in: enough to shape a personal Sprint scene.
        if (chat.done || chat.turns % 4 === 0) maybeGenerateScene('chat');
        msgs.innerHTML = messagesHtml(s, chat);
        root.querySelector('#suggest').innerHTML = suggestionsHtml(res.suggestions);
        // Text chat stays quiet; use the existing play button to listen.
      } catch (err) {
        chat.messages.pop();
        save();
        msgs.innerHTML = messagesHtml(s, chat);
        input.value = text;
        toast(err.message);
      }
      busy = false;
      scroll();
    });

    on(root, 'click', '[data-act]', (el) => {
      const act = el.dataset.act;
      if (act === 'en' && !window.getSelection()?.toString()) el.classList.toggle('show');
      if(act==='close-explain'){requestId++;panel.innerHTML='';selected=null;}
      if(act==='challenge-accept' && chat.challenge){chat.challenge.accepted=true;save();challengeBox.innerHTML=challengeHtml(chat);input.focus();}
      if(act==='challenge-dismiss'){delete chat.challenge;save();challengeBox.innerHTML='';}
      if(act==='challenge-help' && chat.challenge){usedHint=true;recordEvidence(state,chat.challenge.id,'help');save();challengeBox.querySelector('.challenge-help').hidden=false;}
      if (act === 'restart') {
        archiveChat(s.id);
        toast('Saved to Library → Conversations');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
      if (act === 'use') {
        usedHint = true;
        input.value = el.dataset.text;
        input.focus();
      }
      if (act === 'mic') dictate(el, input);
    });
  };
  return { html, bind };
}

function challengeHtml(chat) {
  const c=chat.challenge;if(!c)return '';
  return `<details class="card chat-challenge" ${c.accepted?'open':''}><summary>✦ ${esc(c.title)} · ${c.accepted?'In progress':'Optional challenge · +10 XP'}</summary><p>${esc(c.task)}</p><button class="btn sm" data-act="challenge-help">Show example</button><div class="challenge-help" hidden><p lang="fr">${fr(c.example)}</p><p>${esc(c.why)}</p></div><div class="row-actions">${c.accepted?'': '<button class="btn primary sm" data-act="challenge-accept">Try it</button>'}<button class="btn sm" data-act="challenge-dismiss">Dismiss</button></div></details>`;
}

const suggestionsHtml = (list) =>
  list?.length
    ? `<span class="muted">Ideas:</span>${list.map((x) => `<button class="suggestion" data-act="use" data-text="${esc(x.fr)}" ${FN_BY_ID.has(x.fn) ? `style="${hueStyle(FN_BY_ID.get(x.fn).hue)}"` : ''}><span>${fr(x.fr)}</span><small>${esc(x.en)}</small></button>`).join('')}`
    : '';

export function dictate(btn, target) {
  if (btn._ctl) {
    btn._ctl.stop();
    return;
  }
  const start = target.value ? target.value + ' ' : '';
  btn.classList.add('recording');
  btn._ctl = listen({
    onText: (t) => (target.value = start + t),
    onEnd: (t, err) => {
      btn.classList.remove('recording');
      btn._ctl = null;
      if (err === 'not-allowed') toast('Microphone access was blocked.');
      target.dispatchEvent(new Event('input'));
    },
  });
  if (!btn._ctl) btn.classList.remove('recording');
}

// --- Say it naturally ---------------------------------------------------------------

export function upgradeResultHtml(r, context = '') {
  return `
  <div class="results">
    <p class="understood">${icon('eye')}<span>${esc(r.understood)}</span></p>
    ${r.feedback ? `<div class="card fb-card ok"><p>${esc(r.feedback)}</p></div>` : ''}
    <div class="versions">
      ${r.versions
        .map(
          (v) => `<div class="version reg-${v.register}">
        <div class="v-head">${regBadge(v.register)}<span class="muted">${esc(REGISTERS[v.register]?.hint || '')}</span></div>
        <div class="v-fr">${fr(v.fr)}</div>
        <div class="v-en">${esc(v.en)}</div>
        <p class="note">${esc(v.why)}</p>
        <div class="v-tools">${playBtn(v.fr)}${saveBtn(v.fr, v.en, '', context)}</div>
      </div>`,
        )
        .join('')}
    </div>
    ${r.chunks?.length ? `<h3>Chunks worth stealing</h3><ul class="chunks">${r.chunks.map((c) => `<li><div><strong>${fr(c.fr)}</strong><span>${esc(c.en)}${c.why ? ` · ${esc(c.why)}` : ''}</span></div>${FN_BY_ID.has(c.fn) ? fnChip(c.fn, { small: true }) : ''}${playBtn(c.fr)}${saveBtn(c.fr, c.en, c.fn, context)}</li>`).join('')}</ul>` : ''}
    ${r.words?.length ? `<h3>Vocabulary upgrades</h3><ul class="chunks">${r.words.map((w) => `<li><div><span class="strike">${fr(w.plain)}</span> → <strong>${fr(w.better)}</strong><span>${esc(w.why)}</span></div>${saveBtn(w.better, '', '', '')}</li>`).join('')}</ul>` : ''}
    ${r.tip ? `<p class="tip">${icon('sparkle')}<span>${esc(r.tip)}</span></p>` : ''}
  </div>`;
}

export function renderSay() {
  const html = `
  <a href="#/coach" class="back">${icon('back')}Coach</a>
  <h1>Say it naturally</h1>
  <p class="lede">Type what you want to say: in English, in basic French, or a rough draft. You'll get three natural versions and the patterns behind them.</p>
  ${statusBanner()}
  <form class="card say-form" id="sayForm">
    <textarea id="sayText" rows="4" maxlength="1500" placeholder="e.g. I'm really tired of my job but I don't want to quit yet because the money is good." autocomplete="off"></textarea>
    <div class="say-row">
      <label>Talking to
        <select id="ctx"><option value="any">Anyone</option><option value="friend">A friend</option><option value="work">Colleagues</option><option value="formal">Formal (vous)</option></select>
      </label>
      ${canListen() ? `<button type="button" class="btn" data-act="mic">${icon('mic')}Dictate</button>` : ''}
      <button class="btn primary" type="submit">${icon('sparkle')}Make it natural</button>
    </div>
  </form>
  <div id="out"></div>`;

  const bind = (root) => {
    fillStatus(root);
    bindSave(root, 'Say it naturally');
    const form = root.querySelector('#sayForm');
    const out = root.querySelector('#out');
    on(root, 'click', '[data-act="mic"]', (el) => dictate(el, root.querySelector('#sayText')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = root.querySelector('#sayText').value.trim();
      if (!text) return;
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      out.innerHTML = `<div class="card loading-card"><span class="dots"><i></i><i></i><i></i></span> Finding the natural way to say it…</div>`;
      try {
        const r = await post('/api/upgrade', { text, context: root.querySelector('#ctx').value });
        out.innerHTML = upgradeResultHtml(r, text);
        addXp(2);
      } catch (err) {
        out.innerHTML = `<div class="card error">${esc(err.message)}</div>`;
      }
      btn.disabled = false;
    });
  };
  return { html, bind };
}

// --- Pattern spotter -------------------------------------------------------------------

const SAMPLE = `— Alors, ce week-end, c'était comment ?
— Bah écoute, franchement, pas terrible. Samedi, on devait partir à la campagne, sauf que la voiture est tombée en panne. Du coup, on est restés à Paris.
— Ah bon ? Quelle galère !
— Ouais… Mais bon, au final, on a fait un super resto avec des potes. Et là, devine qui était à la table d'à côté ?
— Je sais pas, dis-moi !
— Ton ancien chef ! Je te jure, j'en revenais pas.
— Sans blague ! Et vous vous êtes parlé ?
— Disons qu'on s'est dit bonjour… Bref, t'as raté un truc.`;

export function highlight(text, spans) {
  const ranges = [];
  let cursor = 0;
  for (const s of spans) {
    let at = text.indexOf(s.text, cursor);
    if (at < 0) at = text.indexOf(s.text);
    if (at < 0) continue;
    const end = at + s.text.length;
    if (ranges.some((r) => at < r.end && end > r.start)) continue;
    ranges.push({ start: at, end, s });
    cursor = end;
  }
  ranges.sort((a, b) => a.start - b.start);
  let html = '';
  let pos = 0;
  for (const r of ranges) {
    html += esc(text.slice(pos, r.start));
    const f = FN_BY_ID.get(r.s.fn);
    html += f ? `<mark class="mv${r.s.fn === 'spoken' ? ' spoken' : ''}" style="${hueStyle(f.hue)}" title="${esc(f.name)}: ${esc(r.s.why)}">${esc(text.slice(r.start, r.end))}</mark>` : esc(text.slice(r.start, r.end));
    pos = r.end;
  }
  return { html: html + esc(text.slice(pos)), count: ranges.length, ranges };
}

export function renderSpot() {
  const html = `
  <a href="#/coach" class="back">${icon('back')}Coach</a>
  <h1>Pattern spotter</h1>
  <p class="lede">Paste French you've heard or read: a podcast transcript, subtitles, a WhatsApp message, an article. The coach marks every conversation move so you can learn to hear them, then picks the phrases most worth stealing.</p>
  ${statusBanner()}
  <form class="card say-form" id="spotForm">
    <textarea id="spotText" rows="8" maxlength="5000" placeholder="Paste some French here…" lang="fr"></textarea>
    <div class="say-row"><button type="button" class="btn" data-act="sample">Try a sample</button><span class="muted" id="len">0 / 5000</span><button class="btn primary" type="submit">${icon('target')}Spot the patterns</button></div>
  </form>
  <div id="out"></div>`;

  const bind = (root) => {
    fillStatus(root);
    bindSave(root, 'Pattern spotter');
    const ta = root.querySelector('#spotText');
    const len = root.querySelector('#len');
    const out = root.querySelector('#out');
    ta.addEventListener('input', () => (len.textContent = `${ta.value.length} / 5000`));
    on(root, 'click', '[data-act="sample"]', () => {
      ta.value = SAMPLE;
      ta.dispatchEvent(new Event('input'));
    });
    root.querySelector('#spotForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      const btn = e.target.querySelector('[type=submit]');
      btn.disabled = true;
      out.innerHTML = `<div class="card loading-card"><span class="dots"><i></i><i></i><i></i></span> Reading it like a linguist…</div>`;
      try {
        const r = await post('/api/analyze', { text });
        const h = highlight(text, r.spans);
        const counts = new Map();
        for (const x of h.ranges) counts.set(x.s.fn, (counts.get(x.s.fn) || 0) + 1);
        out.innerHTML = `<div class="results">
          <p class="understood">${icon('eye')}<span>${esc(r.gist)} <span class="muted">${esc(r.register)}</span></span></p>
          <div class="legend">${[...counts].sort((a, b) => b[1] - a[1]).map(([f, n]) => `<a class="chip fn sm" style="${hueStyle(FN_BY_ID.get(f)?.hue ?? 0)}" href="${f === 'spoken' ? '#/library/spoken' : `#/move/${f}`}">${esc(FN_BY_ID.get(f)?.name || f)} ${n}</a>`).join('')}</div>
          <div class="card analysed">${h.html}</div>
          <p class="hint">Hover or long-press a highlight to see what it does. ${plural(h.count, 'move')} found.</p>
          ${r.chunks?.length ? `<h3>Phrases worth stealing</h3><ul class="chunks">${r.chunks.map((c) => `<li><div><strong>${fr(c.fr)}</strong><span>${esc(c.en)}</span></div>${FN_BY_ID.has(c.fn) ? fnChip(c.fn, { small: true }) : ''}${playBtn(c.fr)}${saveBtn(c.fr, c.en, c.fn, '')}</li>`).join('')}</ul>` : ''}
        </div>`;
        addXp(3);
      } catch (err) {
        out.innerHTML = `<div class="card error">${esc(err.message)}</div>`;
      }
      btn.disabled = false;
    });
  };
  return { html, bind };
}

// --- Speaking prompts -------------------------------------------------------------------

export function renderPrompts() {
  const html = `
  <a href="#/coach" class="back">${icon('back')}Coach</a>
  <h1>Speaking prompts</h1>
  <p class="lede">Talk out loud for one or two minutes, using the target moves. Self-talk is free, private, and it's where fluency is built. ${canListen() ? 'Your browser can transcribe what you say.' : 'Speech recognition works in Chrome, Edge and Safari; elsewhere you can type what you said.'}</p>
  <div class="list">
    ${SPEAKING_PROMPTS.map((p) => `<a class="list-row" href="#/coach/prompt/${p.id}"><div><strong>${fr(p.fr)}</strong><span>${esc(p.en)}</span></div><div class="chips">${p.fns.slice(0, 2).map((f) => fnChip(f, { small: true })).join('')}</div>${icon('next', 'chev')}</a>`).join('')}
  </div>`;
  return { html };
}

export function renderPrompt(id) {
  const p = SPEAKING_PROMPTS.find((x) => x.id === id);
  if (!p) return { html: '' };
  const html = `
  <a href="#/coach/prompts" class="back">${icon('back')}Speaking prompts</a>
  <header class="page-head">
    <span class="eyebrow">Speak for 2 minutes</span>
    <h1>${fr(p.fr)} ${playBtn(p.fr)}</h1>
    <p class="lede">${esc(p.en)}</p>
  </header>
  <div class="card">
    <h3>Use these moves</h3>
    <div class="targets" id="targets">${p.use.map((u) => `<span class="target" data-u="${esc(u)}">${icon('check')}${fr(u)}</span>`).join('')}</div>
  </div>
  <div class="card record">
    <div class="timer" id="timer">2:00</div>
    <div class="row-actions center-row">
      <button class="btn primary big" data-act="rec">${icon('mic')}${canListen() ? 'Start speaking' : 'Start timer'}</button>
    </div>
    <label class="transcript-label">Transcript ${canListen() ? '(edit if it misheard you)' : '(type what you said)'}
      <textarea id="said" rows="6" lang="fr" placeholder="${canListen() ? 'Your words will appear here…' : 'Type what you said…'}"></textarea>
    </label>
    <div class="row-actions"><button class="btn" data-act="check">${icon('target')}Check my moves</button><button class="btn primary" data-act="coach">${icon('sparkle')}Get feedback from the coach</button></div>
  </div>
  <div id="out"></div>`;

  const bind = (root) => {
    bindSave(root, 'Speaking prompt');
    const said = root.querySelector('#said');
    const timer = root.querySelector('#timer');
    let ctl = null;
    let tick = null;
    let left = 120;
    const fmt = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
    const checkMoves = () => {
      const t = normalize(said.value);
      let n = 0;
      root.querySelectorAll('.target').forEach((el) => {
        const parts = el.dataset.u.split('…').map((x) => normalize(x)).filter(Boolean);
        const hit = parts.length && parts.every((x) => t.includes(x));
        el.classList.toggle('hit', hit);
        if (hit) n += 1;
      });
      return n;
    };
    said.addEventListener('input', checkMoves);
    const stopAll = () => {
      ctl?.stop();
      ctl = null;
      clearInterval(tick);
      tick = null;
      const b = root.querySelector('[data-act="rec"]');
      b.classList.remove('recording');
      b.innerHTML = `${icon('mic')}${canListen() ? 'Start again' : 'Start timer'}`;
    };
    on(root, 'click', '[data-act]', async (el) => {
      const act = el.dataset.act;
      if (act === 'rec') {
        if (tick) return stopAll();
        left = 120;
        timer.textContent = fmt(left);
        tick = setInterval(() => {
          left -= 1;
          timer.textContent = fmt(Math.max(0, left));
          if (left <= 0) {
            stopAll();
            addXp(5);
            toast('Time! +5 xp. Now check your moves.');
          }
        }, 1000);
        el.classList.add('recording');
        el.innerHTML = `${icon('stop')}Stop`;
        if (canListen()) {
          const start = said.value ? said.value + ' ' : '';
          // Recognition stops on long pauses: restart it until the timer ends.
          const run = () => {
            const before = said.value ? said.value + ' ' : start;
            ctl = listen({
              onText: (t) => {
                said.value = before + t;
                checkMoves();
              },
              onEnd: (_t, err) => {
                if (err === 'not-allowed') {
                  toast('Microphone access was blocked.');
                  return stopAll();
                }
                if (tick) run();
              },
            });
          };
          run();
        }
      }
      if (act === 'check') {
        const n = checkMoves();
        toast(n ? `You used ${n} of ${p.use.length} target moves.` : 'None of the target moves yet. Try again!');
      }
      if (act === 'coach') {
        const text = said.value.trim();
        if (!text) return toast('Speak or type something first.');
        const out = root.querySelector('#out');
        el.disabled = true;
        out.innerHTML = `<div class="card loading-card"><span class="dots"><i></i><i></i><i></i></span> Listening back to what you said…</div>`;
        try {
          const r = await post('/api/upgrade', { text, context: 'any' });
          out.innerHTML = upgradeResultHtml(r, p.fr);
          addXp(2);
        } catch (err) {
          out.innerHTML = `<div class="card error">${esc(err.message)}</div>`;
        }
        el.disabled = false;
      }
    });
  };
  return { html, bind };
}
