// First-run walkthrough: nine short steps that show how the app works, using the
// app's own components (live sentence anatomy, a chat bubble with feedback).
// Full-screen on phones, a centred card on larger screens. Swipe, arrow keys,
// Back/Next, Skip and Esc all work. Replay it from Settings or the "?" button.

import { state, save } from '../store.js';
import { annotate, analyse, explain } from '../anatomy.js';
import { esc, icon } from '../ui.js';
import { legendHtml } from './structures.js';
import { enter, reduced } from '../anim.js';
import { account } from '../account.js';
import { avatar } from '../avatars.js';

const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" class="logo-bg"/><rect x="8" y="10.5" width="16" height="4.5" rx="2.25" fill="#fff"/><rect x="5.5" y="17.5" width="21" height="4.5" rx="2.25" class="logo-sub"/></svg>`;

const EXAMPLE = 'Ouais, je voulais te demander : ça te dit de prendre un verre après le boulot ?';

const STEPS = [
  {
    id: 'welcome',
    eyebrow: 'Bienvenue',
    title: 'Learn how French conversation is built.',
    body: 'Parlons teaches the patterns native speakers reuse, so in a real conversation you can say what you mean, quickly.',
    visual: () => `<div class="ob-hero">${LOGO}<div class="caption">Ça te dit de parler français ?</div></div>
      <fieldset class="ob-level"><legend>Your French right now</legend>
        <div class="seg seg-4 seg-5">${[['A1', 'Starting'], ['A2', 'Basics'], ['B1', 'Getting by'], ['B2', 'At ease'], ['C1', 'Fluent']]
          .map(([l, d]) => `<label><input type="radio" name="ob-level" value="${l}"${state.settings.level === l ? ' checked' : ''}><span><b>${l}</b><small>${d}</small></span></label>`)
          .join('')}</div>
        <p class="hint">Not sure? Pick your best guess. The placement conversation will find your real level.</p>
      </fieldset>`,
  },
  {
    id: 'sprint',
    eyebrow: 'Every day',
    title: 'One 7-minute Sprint.',
    body: 'Today’s Sprint runs as one continuous loop: no menus, no decisions. It’s the fastest way to make phrases come out automatically.',
    visual: () => `<ol class="ob-steps">
        <li><b>01</b><span><strong>Warm-up</strong>A few reviews, just before you’d forget them</span></li>
        <li><b>02</b><span><strong>The scene</strong>Say it first, then compare with the natural French and the near-misses</span></li>
        <li><b>03</b><span><strong>Your ear</strong>Hear a real line, no text, and catch what it’s doing</span></li>
        <li><b>04</b><span><strong>Use it</strong>Straight into a chat, while it’s fresh</span></li>
      </ol>`,
  },
  {
    id: 'anatomy',
    eyebrow: 'Sentence anatomy',
    title: 'See every sentence as frame + slot.',
    body: 'French all over the app is marked. Learn the frame once, and in real life you only need to find the words for the slot. Tap a mark below.',
    visual: () => `<div class="ob-sentence">${annotate(EXAMPLE)}</div>
      <div class="ob-explain" id="obExplain" aria-live="polite"><span class="muted">Tap a highlighted or underlined word.</span></div>
      ${legendHtml(true)}`,
  },
  {
    id: 'coach',
    eyebrow: 'Talk',
    title: 'Real conversations, with a coach.',
    body: 'Text with characters who each give you a mission. Every message gets a more natural version, and earns XP for effort and quality.',
    visual: () => `<div class="ob-chat">
        <div class="msg a">${avatar('cafe', { hue: 8, size: 'sm' })}<div class="bubble"><div class="fr-line">${annotate('Sans blague ! Et du coup, tu fais quoi maintenant ?')}</div></div></div>
        <div class="msg b"><div class="bubble"><div class="fr-line">${annotate('Je travaille dans une start-up, c’est très bien.')}</div></div></div>
        <span class="xp-chip">+4 xp</span>
        <div class="fb-card ok"><div class="fb-row"><span class="fb-verdict">${icon('sparkle')}More natural:</span><span class="fb-natural">${annotate('Je bosse dans une start-up, c’est top.')}</span></div></div>
      </div>
      <p class="ob-note">${icon('target')}<span><strong>Placement conversation:</strong> chat about anything for a few minutes and get your CEFR level. No corrections during the test. The AI features are free to try for a few days with a free account.</span></p>`,
  },
  {
    id: 'ways',
    eyebrow: 'Ways to learn',
    title: 'Pick the way that fits your day.',
    body: 'Everything feeds the same reviews, so mix them freely. Short and daily beats long and rare.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('go')}<strong>Sprint</strong><span>7 minutes, start to finish. Best for building a daily habit</span></div>
        <div>${icon('dialogue')}<strong>Scenes and dialogues</strong><span>Read, spot and shadow real conversations in the Library</span></div>
        <div>${icon('practice')}<strong>Practice</strong><span>Spaced reviews and “Fill the frame” drills for the phrases you’re about to forget</span></div>
        <div>${icon('book')}<strong>Grammar patterns</strong><span>Short, levelled explanations, linked from the sentences you meet</span></div>
      </div>`,
  },
  {
    id: 'friends',
    eyebrow: 'What’s new',
    title: 'Learn with friends.',
    body: 'Chat is now one inbox: text friends in French, join group chats, and see what everyone has practised.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('user')}<strong>Profiles</strong><span>Add a photo and an @username, then invite friends with a link</span></div>
        <div>${icon('coach')}<strong>Graded bubbles</strong><span>Every message gets an accuracy colour and a language tip. A perfect one earns bonus XP</span></div>
        <div>${icon('flame')}<strong>Activity</strong><span>See friends’ streaks and send a Bravo</span></div>
        <div>${icon('link')}<strong>Shared words</strong><span>Browse a friend’s words and save the ones you like</span></div>
      </div>`,
  },
  {
    id: 'lookup',
    eyebrow: 'What’s new',
    title: 'Look up anything, anywhere.',
    body: 'Double-tap a word, or highlight a phrase, in any French text to see what it means and save it to My words.',
    visual: () => `<div class="ob-sentence">${annotate('Ça te dit de prendre un verre ?')}</div>
      <div class="ob-tiles">
        <div>${icon('search')}<strong>Dictionary</strong><span>Meaning, register and an example, shared across the whole app</span></div>
        <div>${icon('bookmark')}<strong>My words</strong><span>Saved in the Library and added to your reviews</span></div>
        <div>${icon('flame')}<strong>Progress</strong><span>Tap your streak for a practice calendar and fluency forecast</span></div>
      </div>`,
  },
  {
    id: 'library',
    eyebrow: 'Everything else',
    title: 'Your toolkit.',
    body: 'Everything you learn feeds your reviews, and everything you say is saved.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('home')}<strong>Today</strong><span>The 5-minute Sprint, your streak and what to do next</span></div>
        <div>${icon('library')}<strong>Library</strong><span>Moves, scenes, dialogues to read, spot and shadow, your notebook</span></div>
        <div>${icon('practice')}<strong>Practice</strong><span>Spaced repetition and “Fill the frame” drills</span></div>
        <div>${icon('coach')}<strong>Chat</strong><span>Text friends in French, or practise with AI partners and tools</span></div>
      </div>`,
  },
  {
    id: 'start',
    eyebrow: 'Ready',
    title: 'Where do you want to start?',
    body: 'You can replay this tour any time from Settings.',
    visual: () => `<div class="ob-choices">
        ${account.user ? '' : `<a class="ob-choice primary" href="#/account" data-finish>${icon('user')}<span><strong>Create a free account</strong><small>Save your progress, sync devices, and try the AI coach free for a few days</small></span>${icon('next')}</a>`}
        <a class="ob-choice${account.user ? ' primary' : ''}" href="#/placement" data-finish>${icon('target')}<span><strong>Find my level</strong><small>A short conversation on any topic${account.user ? '' : ' (needs an account)'}</small></span>${icon('next')}</a>
        <a class="ob-choice" href="#/sprint" data-finish>${icon('go')}<span><strong>Start today’s Sprint</strong><small>About 7 minutes</small></span>${icon('next')}</a>
        <button class="ob-choice" type="button" data-finish>${icon('home')}<span><strong>Look around first</strong><small>Go to Today</small></span>${icon('next')}</button>
      </div>`,
  },
];

let open = false;

export function shouldOnboard() {
  return !state.settings.onboarded;
}

export function startOnboarding() {
  if (open) return;
  open = true;
  let i = 0;
  const lastFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'onboard';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-labelledby', 'obTitle');
  wrap.innerHTML = `<div class="ob-card">
      <header class="ob-top">
        <div class="ob-dots" role="tablist" aria-label="Steps">${STEPS.map((s, n) => `<button class="ob-dot" type="button" data-go="${n}" aria-label="Step ${n + 1}: ${esc(s.eyebrow)}"></button>`).join('')}</div>
        <button class="btn sm ob-skip" type="button" data-finish>Skip</button>
      </header>
      <div class="ob-body" id="obBody"></div>
      <footer class="ob-foot">
        <button class="btn" type="button" data-back>${icon('back')}Back</button>
        <button class="btn primary" type="button" data-next>Next${icon('next')}</button>
      </footer>
    </div>`;
  document.body.append(wrap);
  document.documentElement.classList.add('ob-open');
  const body = wrap.querySelector('#obBody');

  const render = (dir = 1) => {
    const s = STEPS[i];
    body.innerHTML = `<div class="ob-slide">
        <p class="eyebrow">${esc(s.eyebrow)}</p>
        <h2 id="obTitle" class="ob-title" tabindex="-1">${esc(s.title)}</h2>
        <p class="ob-text">${esc(s.body)}</p>
        <div class="ob-visual">${s.visual()}</div>
      </div>`;
    body.scrollTop = 0;
    wrap.querySelectorAll('.ob-dot').forEach((d, n) => {
      d.classList.toggle('on', n === i);
      d.setAttribute('aria-current', n === i ? 'step' : 'false');
    });
    wrap.querySelector('[data-back]').style.visibility = i === 0 ? 'hidden' : 'visible';
    const next = wrap.querySelector('[data-next]');
    next.hidden = i === STEPS.length - 1;
    wrap.querySelector('.ob-skip').hidden = i === STEPS.length - 1;
    if (!reduced() && window.Motion) window.Motion.animate(body.firstElementChild, { opacity: [0, 1], x: [24 * dir, 0] }, { duration: 0.38, ease: [0.22, 1, 0.36, 1] });
    enter(body.querySelector('.ob-visual'), { y: 10, gap: 0.05, delay: 0.08 });
    // Move focus to the step title so screen readers announce it (no visible ring on tap).
    body.querySelector('#obTitle')?.focus({ preventScroll: true });
  };
  const go = (n) => {
    if (n < 0 || n >= STEPS.length || n === i) return;
    const dir = n > i ? 1 : -1;
    i = n;
    render(dir);
  };

  const finish = () => {
    state.settings.onboarded = true;
    save();
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('ob-open');
    wrap.classList.add('closing');
    setTimeout(() => wrap.remove(), reduced() ? 0 : 220);
    open = false;
    lastFocus?.focus?.({ preventScroll: true });
  };

  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) go(i + 1);
    else if (e.target.closest('[data-back]')) go(i - 1);
    else if (e.target.closest('[data-go]')) go(Number(e.target.closest('[data-go]').dataset.go));
    else if (e.target.closest('[data-finish]')) {
      const link = e.target.closest('a[data-finish]');
      finish();
      if (!link) location.hash = '#/';
    }
    // Tap a mark in the example sentence: explain it inline.
    const mark = e.target.closest('.ob-sentence .an[data-an]');
    if (mark) {
      try {
        const parts = explain(JSON.parse(mark.dataset.an));
        const p = parts[parts.length - 1];
        body.querySelector('#obExplain').innerHTML = `<strong>${esc({ frame: 'Frame', slot: 'Slot', slang: 'Slang', spoken: 'Spoken', verb: 'Verb form' }[p.kind])}: ${esc(p.title)}</strong> ${esc(p.en || p.note || '')}${p.kind === 'slang' && p.note ? ` <span class="muted">${esc(p.note)}</span>` : ''}`;
      } catch {
        /* ignore malformed marks */
      }
    }
  });
  wrap.addEventListener('change', (e) => {
    if (e.target.name === 'ob-level') {
      state.settings.level = e.target.value;
      save();
    }
  });

  // Swipe between steps on touch screens.
  let sx = 0;
  let sy = 0;
  body.addEventListener('touchstart', (e) => ([sx, sy] = [e.touches[0].clientX, e.touches[0].clientY]), { passive: true });
  body.addEventListener(
    'touchend',
    (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(i + (dx < 0 ? 1 : -1));
    },
    { passive: true },
  );

  const onKey = (e) => {
    if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight' && e.target.tagName !== 'INPUT') go(i + 1);
    else if (e.key === 'ArrowLeft' && e.target.tagName !== 'INPUT') go(i - 1);
    else if (e.key === 'Tab') {
      // Keep focus inside the walkthrough.
      const f = [...wrap.querySelectorAll('button:not([hidden]), a[href], input')].filter((x) => x.offsetParent !== null && getComputedStyle(x).visibility !== 'hidden');
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) (e.preventDefault(), f[f.length - 1].focus());
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) (e.preventDefault(), f[0].focus());
    }
  };
  document.addEventListener('keydown', onKey);
  render();
  requestAnimationFrame(() => wrap.classList.add('open'));
}

// Used by tests: every step renders and the example sentence has marks to tap.
export const ONBOARDING_STEPS = STEPS;
export const exampleHasMarks = () => {
  const { structure, signal } = analyse(EXAMPLE);
  return structure.length > 0 && signal.length > 0;
};
