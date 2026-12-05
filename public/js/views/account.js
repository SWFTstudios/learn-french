// #/account: create an account or log in (email + password + a code sent by email),
// then see your plan, your sync status and your vocabulary. Accounts are optional: without
// one, everything except the AI coach still works and your progress stays on this device.

import { account, onAccount, signup, verify, login, resendCode, forgotPassword, resetPassword, logout, deleteAccount, syncNow, accountError, ApiError, startCheckout, openBillingPortal, refreshAccount } from '../account.js';
import { net, onNet } from '../connectivity.js';
import { state, learnedCount } from '../store.js';
import { balance } from '../rewards.js';
import { tiersEarned, starsLeft } from '../badges.js';
import { activeColorway, rarityName } from '../colorways.js';
import { vocabSize, vocabCount } from '../vocab.js';
import { exportVocabulary, importFromFile } from '../data-tools.js';
import { esc, icon, sheet, toast, plural } from '../ui.js';
import { aboutLink } from './about.js';
import { LATEST, hasUnreadNews } from '../whatsnew.js';
import { openReport } from '../report.js';
import { isAdminAccount } from './admin.js';

const ago = (ts) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'short' });
};

const field = (name, label, attrs = '', hint = '') => `<label>${label}<input name="${name}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;
const passwordField = (name, label, auto, hint) => `<label>${label}<span class="pw"><input name="${name}" type="password" autocomplete="${auto}" minlength="8" maxlength="128" required><button type="button" class="pw-toggle" data-act="pw" aria-label="Show password">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</label>`;

// --- Signed-out screens ------------------------------------------------------------------------

function authHtml(v) {
  const signupMode = v.mode === 'signup';
  return `<section class="card auth">
    <div class="seg seg-2" role="radiogroup" aria-label="Create an account or log in">
      <label><input type="radio" name="mode" value="signup"${signupMode ? ' checked' : ''}><span>Create account</span></label>
      <label><input type="radio" name="mode" value="login"${signupMode ? '' : ' checked'}><span>Log in</span></label>
    </div>
    <form id="authForm" class="settings" novalidate>
      ${field('email', 'Email', `type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" required value="${esc(v.email || '')}"`)}
      ${passwordField('password', 'Password', signupMode ? 'new-password' : 'current-password', signupMode ? 'At least 8 characters.' : '')}
      <p class="form-error" role="alert">${esc(v.error || '')}</p>
      <button class="btn primary big wide" type="submit"${v.busy ? ' disabled' : ''}>${v.busy ? 'One moment…' : signupMode ? 'Create account' : 'Log in'}</button>
      ${signupMode ? '' : '<button type="button" class="link-btn" data-act="forgot">Forgot your password?</button>'}
    </form>
  </section>
  <p class="hint">No account? Everything except the AI coach still works, and your progress stays on this device.</p>`;
}

function codeHtml(v, { reset = false } = {}) {
  return `<section class="card auth">
    <h3>Check your email</h3>
    <p class="muted">We sent a 6-digit code to <strong>${esc(v.email)}</strong>. ${reset ? 'Enter it with your new password.' : 'Enter it to finish creating your account.'} It expires in 10 minutes.</p>
    <form id="codeForm" class="settings" novalidate>
      ${field('code', 'Code', 'inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" class="code-input" required autofocus')}
      ${reset ? passwordField('password', 'New password', 'new-password', 'At least 8 characters.') : ''}
      <p class="form-error" role="alert">${esc(v.error || '')}</p>
      <button class="btn primary big wide" type="submit"${v.busy ? ' disabled' : ''}>${reset ? 'Set password and log in' : 'Verify'}</button>
      <div class="row-actions">
        <button type="button" class="btn sm" data-act="resend"${v.wait > 0 ? ' disabled' : ''}>${v.wait > 0 ? `Resend in ${v.wait}s` : 'Resend code'}</button>
        <button type="button" class="btn sm" data-act="back">Use a different email</button>
      </div>
    </form>
  </section>`;
}

function forgotHtml(v) {
  return `<section class="card auth">
    <h3>Reset your password</h3>
    <p class="muted">Enter your email and we’ll send a code to choose a new one.</p>
    <form id="forgotForm" class="settings" novalidate>
      ${field('email', 'Email', `type="email" inputmode="email" autocomplete="email" autocapitalize="none" required value="${esc(v.email || '')}"`)}
      <p class="form-error" role="alert">${esc(v.error || '')}</p>
      <button class="btn primary big wide" type="submit"${v.busy ? ' disabled' : ''}>Send code</button>
      <button type="button" class="link-btn" data-act="back">Back to log in</button>
    </form>
  </section>`;
}

// --- Signed-in screen --------------------------------------------------------------------------

const money = (cents) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const day = (ts) => new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'long' });
export const PRO_PERKS = ['Unlimited AI conversation partners', 'Corrections and “say it naturally” rewrites', 'Coaching in your friends’ chats', 'Pattern spotter, scenes and the speaking test'];

// The two Parlons Pro options (yearly first), or "coming soon" while billing is switched off.
export function proOffer() {
  const b = account.billing;
  if (!b?.on) return '<p class="hint">Parlons Pro is coming soon.</p>';
  const { month, year } = b.prices;
  const save = Math.round((1 - year / (month * 12)) * 100);
  return `<ul class="pro-perks">${PRO_PERKS.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    <div class="pro-options">
      <button class="btn primary" data-act="pro-year">${money(year)} a year <small>${money(Math.round(year / 12))}/month · save ${save}%</small></button>
      <button class="btn" data-act="pro-month">${money(month)} a month</button>
    </div>
    <p class="hint">Secure payment by Stripe. Cancel anytime from this page.</p>`;
}

function planHtml() {
  const e = account.entitlement;
  if (!e) return '';
  if (e.state === 'trial') {
    const u = account.usage;
    const used = u?.callsToday || 0;
    const cap = u?.dailyTrialLimit;
    return `<section class="card plan trial">
      <div class="card-head"><h3>${icon('sparkle')} Free AI trial</h3><span class="chip">${plural(e.trialDaysLeft, 'day')} left</span></div>
      <p class="muted">The AI coach, rewrites, pattern spotter and speaking test are free during your trial. Lessons, reviews, dialogues and all your progress stay free.</p>
      ${cap ? `<div class="meter"><div style="width:${Math.min(100, (used / cap) * 100)}%"></div></div><p class="hint">${used} of ${cap} AI messages used today</p>` : ''}
      ${account.billing?.on ? `<h4>Keep the AI after your trial</h4><p class="hint">Subscribe now and your first payment waits until the trial ends.</p>${proOffer()}` : ''}
    </section>`;
  }
  if (e.state === 'ended' || e.state === 'unverified') {
    return `<section class="card plan ended">
      <div class="card-head"><h3>${icon('sparkle')} Parlons Pro</h3></div>
      <p class="muted">${e.state === 'ended' ? 'Your free AI trial has ended. ' : ''}Everything else keeps working, and your progress stays saved. Pro turns the AI coach on.</p>
      ${proOffer()}
    </section>`;
  }
  if (e.state === 'pro') {
    const late = e.subscriptionStatus === 'past_due' ? '<div class="banner">Your last payment didn’t go through. Update your card to keep Pro.</div>' : '';
    const renew = e.cancelAtPeriodEnd && e.paidUntil ? `Ends around ${day(e.paidUntil)}. You won’t be charged again.` : e.subscriptionStatus === 'trialing' ? 'Your first payment is when your free trial ends.' : 'Renews automatically.';
    return `<section class="card plan pro">
      <div class="card-head"><h3>${icon('sparkle')} Parlons Pro</h3><span class="chip">Pro</span></div>
      ${late}<p class="muted">The AI coach is on. Merci ! ${esc(renew)}</p>
      ${e.hasBilling ? '<button class="btn sm" data-act="pro-manage">Manage subscription</button>' : ''}
    </section>`;
  }
  if (e.state === 'gift') {
    return `<section class="card plan gift">
      <div class="card-head"><h3>${icon('sparkle')} Golden ticket</h3><span class="chip">Free until ${esc(day(e.freeUntil))}</span></div>
      <p class="muted">You earned free AI time. Keep your streak going!</p>
      ${account.billing?.on ? proOffer() : ''}
    </section>`;
  }
  return `<section class="card plan"><div class="card-head"><h3>${icon('sparkle')} AI coach</h3><span class="chip">${e.state === 'admin' ? 'Admin' : 'Credit'}</span></div><p class="muted">Everything is switched on.</p></section>`;
}

function syncText() {
  if (!net.online) return 'Offline. Changes are saved on this device and will sync when you’re back online.';
  if (account.error === 'login') return 'Your session ended. Please log in again.';
  if (account.syncing) return 'Syncing…';
  if (account.error) return 'Couldn’t sync just now. We’ll try again shortly.';
  return account.lastSync ? `Synced ${ago(account.lastSync)}.` : 'Not synced yet.';
}

function signedInHtml() {
  const u = account.user;
  return `<section class="card profile">
      <div class="profile-row"><span class="avatar big" style="--h:233">${esc(u.email[0].toUpperCase())}</span>
        <div><strong class="profile-email">${esc(u.email)}</strong><p class="hint">Member since ${new Date(u.createdAt).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</p></div></div>
    </section>
    ${planHtml()}
    <section class="card">
      <div class="card-head"><h3>${icon('cloud')} Saved to your account</h3><button class="btn sm" data-act="sync"${net.online && !account.syncing ? '' : ' disabled'}>Sync now</button></div>
      <p class="muted" id="syncText">${esc(syncText())}</p>
      <p class="hint">Your lessons, reviews, notebook, conversations and vocabulary are saved here, so you can pick up on any device.</p>
    </section>
    <section class="card">
      <div class="card-head"><h3>Your vocabulary</h3></div>
      <div class="stat-row">
        <div><strong>${vocabSize().toLocaleString()}</strong><span>words</span></div>
        <div><strong>${vocabCount('u').toLocaleString()}</strong><span>used in chats</span></div>
        <div><strong>${learnedCount().toLocaleString()}</strong><span>phrases learned</span></div>
      </div>
      ${vocabToolsHtml()}
    </section>
    <section class="card">
      <div class="row-actions" style="margin-top:0">
        <button class="btn" data-act="logout">Log out</button>
        <button class="btn danger" data-act="delete">Delete account</button>
      </div>
      <p class="hint">Logging out keeps your progress on this device. Deleting removes your account and everything saved on our servers.</p>
    </section>`;
}

const vocabToolsHtml = () => `<div class="row-actions">
    <button class="btn" data-act="export-vocab">${icon('download')}Export CSV</button>
    <label class="btn">${icon('upload')}Import a word list<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain,application/json" id="wordFile" hidden></label>
  </div>
  <p class="hint">Bring words from a spreadsheet, an Anki export or a text file (one word or phrase per line). We’ll add them to your vocabulary and suggest a starting level.</p>`;

// Tell us about a problem; the team also gets its review page here.
const helpRows = () => `<button type="button" class="group-row" data-report><span>Report an issue</span><span class="muted">Bugs and ideas</span>${icon('next', 'chev')}</button>
    ${isAdminAccount() ? `<a href="#/admin/reports" class="group-row"><span>Issue reports</span><span class="muted">For the team</span>${icon('next', 'chev')}</a>` : ''}`;

// --- Page ----------------------------------------------------------------------------------------

export function renderAccount() {
  const s = state.settings;
  const html = `<header class="page-head"><h1>You</h1><p class="lede">Your account, your goal and how Parlons sounds.</p></header>
  <div class="glass group">
    <a href="#/news" class="group-row"><span>What’s new${hasUnreadNews(state) ? ' <i class="wn-dot" aria-label="new"></i>' : ''}</span><span class="muted">${esc(LATEST.date)}</span>${icon('next', 'chev')}</a>
    <a href="#/rewards" class="group-row"><span>Rewards</span><span class="muted">${balance(state)} XP to spend</span>${icon('next', 'chev')}</a>
    <a href="#/badges" class="group-row"><span>Badges</span><span class="muted">${tiersEarned(state)} earned · ✦ ${starsLeft(state)}</span>${icon('next', 'chev')}</a>
    <a href="#/colorways" class="group-row"><span>Colorway</span><span class="muted">${esc(activeColorway(state).name)} · ${esc(rarityName(activeColorway(state)))}</span>${icon('next', 'chev')}</a>
    <a href="#/settings" class="group-row"><span>Daily goal</span><span class="muted">${s.goal} XP</span>${icon('next', 'chev')}</a>
    <a href="#/settings" class="group-row"><span>Level</span><span class="muted">${esc(s.level || 'B1')}</span>${icon('next', 'chev')}</a>
    <a href="#/settings" class="group-row"><span>Theme</span><span class="muted">${({ light: 'Light', dark: 'Dark' })[s.theme] || 'Auto'}</span>${icon('next', 'chev')}</a>
    <a href="#/placement" class="group-row"><span>${(state.placements || []).some((p) => p.report) ? 'Retake placement' : 'Find your level'}</span>${icon('next', 'chev')}</a>
    <button type="button" class="group-row" data-act="tour"><span>How Parlons works</span>${icon('next', 'chev')}</button>
    <a href="#/settings" class="group-row"><span>All settings</span><span class="muted">Voice, speed, backup</span>${icon('next', 'chev')}</a>
  </div>
  <div class="glass group" id="helpGroup">${helpRows()}</div>
  <h2 class="section-title">Account</h2>
  <div id="acct"></div>
  ${aboutLink()}`;

  const bind = (root) => {
    const help = root.querySelector('#helpGroup');
    help.addEventListener('click', (e) => e.target.closest('[data-report]') && openReport());
    const offHelp = onAccount(() => (help.isConnected ? (help.innerHTML = helpRows()) : offHelp()));
    const host = root.querySelector('#acct');
    // Back from Stripe Checkout: Stripe tells our server by webhook a moment later, so look again a few times.
    const back = new URLSearchParams(location.hash.split('?')[1] || '').get('pro');
    if (back === 'welcome') {
      toast('Bienvenue dans Parlons Pro !');
      [1500, 4000, 9000].forEach((ms) => setTimeout(() => host.isConnected && refreshAccount(), ms));
    }
    if (back) history.replaceState(null, '', '#/account');
    const v = { mode: 'signup', step: 'auth', email: '', error: '', busy: false, wait: 0 };
    let tick = null;

    const paint = () => {
      const typing = host.contains(document.activeElement) && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);
      if (account.user) {
        host.innerHTML = signedInHtml();
        return;
      }
      if (typing && !v.repaint) return; // never rebuild a form under someone's fingers
      v.repaint = false;
      const lede = `<p class="lede">Save your progress, pick up on any device, and unlock the AI coach free for a few days. Create an account with your email.</p>`;
      host.innerHTML =
        (v.step === 'auth' ? lede + authHtml(v) : v.step === 'verify' ? codeHtml(v) : v.step === 'forgot' ? forgotHtml(v) : codeHtml(v, { reset: true })) +
        (account.available ? '' : '<div class="banner">Accounts aren’t switched on for this app yet.</div>');
    };
    const redraw = () => ((v.repaint = true), paint());

    const startWait = (seconds = 60) => {
      v.wait = seconds;
      clearInterval(tick);
      tick = setInterval(() => {
        v.wait -= 1;
        if (v.wait <= 0 || !host.isConnected) clearInterval(tick);
        const btn = host.querySelector('[data-act="resend"]');
        if (btn) {
          btn.disabled = v.wait > 0;
          btn.textContent = v.wait > 0 ? `Resend in ${v.wait}s` : 'Resend code';
        }
      }, 1000);
    };

    const guard = async (fn) => {
      v.busy = true;
      v.error = '';
      const submit = host.querySelector('button[type=submit]');
      if (submit) submit.disabled = true; // keep what they typed while we work
      host.querySelectorAll('.form-error').forEach((p) => (p.textContent = ''));
      try {
        await fn();
      } catch (err) {
        v.error = accountError(err);
        if (err instanceof ApiError && err.data?.retryAfter && ['cooldown', 'locked'].includes(err.code)) v.error += ` (${Math.ceil(err.data.retryAfter / 60) || 1} min)`;
      }
      v.busy = false;
      redraw();
    };

    // Typing and choices
    host.addEventListener('change', (e) => {
      if (e.target.name === 'mode') {
        v.mode = e.target.value;
        v.error = '';
        v.email = host.querySelector('[name=email]')?.value || v.email;
        redraw();
      }
    });
    host.addEventListener('input', (e) => {
      if (e.target.name === 'code') {
        e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
        if (e.target.value.length === 6 && v.step === 'verify') host.querySelector('#codeForm').requestSubmit();
      }
    });

    host.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (e.target.id === 'authForm') {
        v.email = String(f.get('email')).trim();
        const password = String(f.get('password'));
        guard(async () => {
          if (v.mode === 'signup') {
            try {
              await signup(v.email, password);
              startWait();
            } catch (err) {
              // A code went out moments ago (they signed up twice): just take them to the code screen.
              if (err.code !== 'cooldown') throw err;
              startWait(err.data?.retryAfter || 60);
            }
            v.step = 'verify';
          } else {
            const r = await login(v.email, password);
            if (r.needsVerification) {
              v.step = 'verify';
              startWait();
            } else toast('Welcome back.');
          }
        });
      } else if (e.target.id === 'codeForm') {
        const code = String(f.get('code'));
        guard(async () => {
          if (v.step === 'reset') await resetPassword(v.email, code, String(f.get('password')));
          else await verify(v.email, code);
          toast(v.step === 'reset' ? 'Password changed. You’re logged in.' : 'Your account is ready. Welcome!');
          v.step = 'auth';
        });
      } else if (e.target.id === 'forgotForm') {
        v.email = String(f.get('email')).trim();
        guard(async () => {
          await forgotPassword(v.email);
          v.step = 'reset';
          startWait();
        });
      }
    });

    host.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'pw') {
        const input = e.target.closest('.pw').querySelector('input');
        input.type = input.type === 'password' ? 'text' : 'password';
        e.target.textContent = input.type === 'password' ? 'Show' : 'Hide';
        e.target.setAttribute('aria-label', input.type === 'password' ? 'Show password' : 'Hide password');
      } else if (act === 'forgot') {
        v.email = host.querySelector('[name=email]')?.value || v.email;
        v.step = 'forgot';
        redraw();
      } else if (act === 'back') {
        v.step = 'auth';
        v.error = '';
        redraw();
      } else if (act === 'resend') {
        guard(async () => {
          await resendCode(v.email, v.step === 'reset' ? 'reset' : 'verify');
          startWait();
          toast('New code sent.');
        });
      } else if (act === 'sync') {
        await syncNow();
        toast(account.error ? 'Couldn’t sync.' : 'Synced.');
      } else if (act === 'logout') {
        await logout();
        toast('Logged out. Your progress is still on this device.');
      } else if (act === 'pro-month' || act === 'pro-year' || act === 'pro-manage') {
        const btn = e.target.closest('button');
        btn.disabled = true;
        try {
          await (act === 'pro-manage' ? openBillingPortal() : startCheckout(act === 'pro-year' ? 'year' : 'month'));
        } catch (err) {
          btn.disabled = false;
          toast(accountError(err));
        }
      } else if (act === 'export-vocab') exportVocabulary();
      else if (act === 'delete') confirmDelete();
    });
    host.addEventListener('change', async (e) => {
      if (e.target.id === 'wordFile') {
        await importFromFile(e.target.files[0]);
        e.target.value = '';
        paint();
      }
    });

    const confirmDelete = () =>
      sheet(
        `<h3>Delete your account?</h3>
         <p>This permanently deletes your account and everything saved on our servers: progress, vocabulary and conversations. Progress on this device is cleared too. Export your vocabulary first if you want to keep it.</p>
         <form id="delForm" class="settings" novalidate>
           ${passwordField('password', 'Your password', 'current-password')}
           <p class="form-error" role="alert"></p>
           <div class="row-actions"><button class="btn danger" type="submit">Delete everything</button><button class="btn" type="button" data-close>Cancel</button></div>
         </form>`,
        {
          onMount: (el, close) => {
            el.querySelector('.pw-toggle').addEventListener('click', (ev) => {
              const input = el.querySelector('input[name=password]');
              input.type = input.type === 'password' ? 'text' : 'password';
              ev.currentTarget.textContent = input.type === 'password' ? 'Show' : 'Hide';
            });
            el.querySelector('#delForm').addEventListener('submit', async (ev) => {
              ev.preventDefault();
              const err = el.querySelector('.form-error');
              try {
                await deleteAccount(String(new FormData(ev.target).get('password')));
                close();
                toast('Your account was deleted.');
              } catch (error) {
                err.textContent = accountError(error);
              }
            });
          },
        },
      );

    const unsubscribe = [
      onAccount(() => (host.isConnected ? paint() : unsubscribe.forEach((u) => u()))),
      onNet(() => (host.isConnected ? paint() : null)),
    ];
    paint();
  };
  return { html, bind };
}
