// First-run walkthrough: short steps that show how the app works, using the
// app's own components (live sentence anatomy, a chat bubble with feedback).
// Full-screen on phones, a centred card on larger screens. Swipe, arrow keys,
// Back/Next, Skip and Esc all work. Replay it from Settings or the "?" button.

import { state, save } from '../store.js';
import { annotate, analyse, explain } from '../anatomy.js';
import { esc, icon } from '../ui.js';
import { lockScroll } from '../scroll-lock.js';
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
    id: 'loop',
    eyebrow: 'How it works',
    title: 'Built around one loop.',
    body: 'Every part of Parlons is a piece of the same habit. You meet French in context, understand it, keep it, and then use it. The reviews make sure it lasts.',
    visual: () => `<ol class="ob-steps">
        <li><b>01</b><span><strong>Meet it</strong>Scenes, dialogues and chats show real phrases in context</span></li>
        <li><b>02</b><span><strong>Understand it</strong>Tap any word for its meaning, and see each sentence as frame + slot</span></li>
        <li><b>03</b><span><strong>Keep it</strong>Save words and your own photo cards to your Notebook</span></li>
        <li><b>04</b><span><strong>Review it</strong>Spaced practice brings each one back just before you’d forget</span></li>
        <li><b>05</b><span><strong>Use it</strong>Say it in a chat, with a friend or an AI partner, and get a more natural version</span></li>
      </ol>`,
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
        <div class="msg b"><div class="bubble"><div class="fr-line">${annotate('Je travaille dans une start-up, c’est très bien.')}</div></div><span class="xp-chip"><b>+4</b><i>xp</i></span></div>
        <div class="fb-card ok"><div class="fb-row"><span class="fb-verdict">${icon('sparkle')}More natural:</span><span class="fb-natural">${annotate('Je bosse dans une start-up, c’est top.')}</span></div></div>
      </div>
      <p class="ob-note">${icon('target')}<span><strong>Placement conversation:</strong> chat about anything for a few minutes and get your CEFR level. No corrections during the test. The AI features are free to try for a few days with a free account.</span></p>`,
  },
  {
    id: 'lookup',
    eyebrow: 'Understand',
    title: 'Look up anything, anywhere.',
    body: 'Double-tap a word, or highlight a phrase, in any French text: lessons, chats, dialogues. You get the meaning, how formal it is and an example, then save it with one tap.',
    visual: () => `<div class="ob-sentence">${annotate('Ça te dit de prendre un verre ?')}</div>
      <div class="ob-tiles">
        <div>${icon('search')}<strong>Shared dictionary</strong><span>Every word anyone looks up is kept for everyone, so most lookups are instant and free</span></div>
        <div>${icon('bookmark')}<strong>My words</strong><span>Saved words join your reviews, so you meet them again just before you forget</span></div>
        <div>${icon('sparkle')}<strong>AI only when needed</strong><span>Only a word nobody has looked up yet asks the AI, once, and the answer is saved for good</span></div>
      </div>`,
  },
  {
    id: 'notebook',
    eyebrow: 'Make it yours',
    title: 'Your own quiz cards, with photos.',
    body: 'Add any word or phrase you meet in real life to your Notebook. Practise them like flashcards, and add a photo if a picture helps it stick.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('pen')}<strong>Add a card</strong><span>Type the French and what it means. That’s all it needs</span></div>
        <div>${icon('camera')}<strong>Photo (optional)</strong><span>Take one with your camera or choose one from your photos. It shows up when you practise that card</span></div>
        <div>${icon('practice')}<strong>Practised for you</strong><span>The same spaced reviews as everything else, so cards come back at the right time</span></div>
      </div>
      <p class="ob-note">${icon('info')}<span>Photos stay on your device, so they are private and don’t use your data.</span></p>`,
  },
  {
    id: 'offline',
    eyebrow: 'Anywhere',
    title: 'Learn without wifi.',
    body: 'Parlons works on a plane or on the metro. Lessons, reviews and your notebook run offline, and your progress syncs when you’re back online.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('wifioff')}<strong>Offline by default</strong><span>Practise, review and add cards with no signal</span></div>
        <div>${icon('download')}<strong>Save definitions</strong><span>In your Notebook, one tap puts dictionary entries on your phone, so word lookups work offline too</span></div>
        <div>${icon('cloud')}<strong>Sync later</strong><span>Create a free account to keep your progress across devices</span></div>
      </div>
      <p class="ob-note">${icon('sparkle')}<span><strong>Light on AI:</strong> the dictionary comes first and is free. The AI only steps in when you ask it to, a few words at a time.</span></p>`,
  },
  {
    id: 'friends',
    eyebrow: 'Together',
    title: 'Learn with friends.',
    body: 'Chat is one inbox: text friends in French, join group chats and see what everyone has practised. It’s the fastest way to use what you learn.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('user')}<strong>Profiles</strong><span>Add a photo and an @username, then invite friends with a link</span></div>
        <div>${icon('coach')}<strong>Graded bubbles</strong><span>Every message gets an accuracy colour and a tip. Tap a highlight to see why</span></div>
        <div>${icon('flame')}<strong>Activity</strong><span>See friends’ streaks and send a Bravo</span></div>
        <div>${icon('bell')}<strong>Gentle reminders</strong><span>Optional emails when a friend writes or you’re due a practice. You choose in Settings</span></div>
      </div>`,
  },
  {
    id: 'xp',
    eyebrow: 'Keep going',
    title: 'Effort earns XP you can spend.',
    body: 'You earn XP for practising, chatting and keeping your streak. Spend it on streak freezes that save a missed day, and on chat colours.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('flame')}<strong>Streak</strong><span>Tap it for your practice calendar and a fluency forecast</span></div>
        <div>${icon('check')}<strong>Rewards</strong><span>See the cost and what you’ll have left before you spend anything</span></div>
        <div>${icon('target')}<strong>Your level</strong><span>A short placement conversation finds your CEFR level, and you can retake it any time</span></div>
      </div>`,
  },
  {
    id: 'library',
    eyebrow: 'The map',
    title: 'Where everything lives.',
    body: 'Four tabs along the bottom. Everything you do feeds the same reviews, so mix them freely.',
    visual: () => `<div class="ob-tiles">
        <div>${icon('home')}<strong>Today</strong><span>Your 7-minute Sprint, streak, XP and what to do next</span></div>
        <div>${icon('library')}<strong>Library</strong><span>Scenes, dialogues, grammar patterns, verb forms, My words and your Notebook</span></div>
        <div>${icon('practice')}<strong>Practice</strong><span>Spaced reviews and “Fill the frame” drills for what you’re about to forget</span></div>
        <div>${icon('coach')}<strong>Chat</strong><span>Friends, groups and AI partners with missions</span></div>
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
  const unlock = lockScroll();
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
    unlock();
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
