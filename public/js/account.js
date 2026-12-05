// The learner's account on this device: signing in and out, and keeping progress in sync
// with the server. The app always works from what's saved on the device; syncing happens
// quietly in the background and simply waits while offline.

import { state, replaceState, onChange, resetAll, today } from './store.js';
import { mergeState, sanitizeState, canon } from './merge.js';
import { net, onNet, reportFailure } from './connectivity.js';

const CACHE_KEY = 'learn-french:account';
const SYNC_DELAY = 4000;
const PULL_EVERY = 5 * 60 * 1000;

export const account = {
  ready: false, // have we heard from the server (or the cache) yet?
  available: true, // false if the server has no accounts set up
  user: null,
  entitlement: null,
  usage: null,
  profile: null,
  billing: null, // { on, prices: { month, year, currency } } for Parlons Pro
  syncing: false,
  lastSync: null,
  error: null,
};

const subscribers = new Set();
export const onAccount = (fn) => (subscribers.add(fn), () => subscribers.delete(fn));
const emit = () => subscribers.forEach((fn) => fn(account));

export class ApiError extends Error {
  constructor(code, status, data = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

async function api(path, { method = 'POST', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    reportFailure();
    throw new ApiError('network', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'connection', res.status, data);
  return data;
}

const ERRORS = {
  'bad-email': 'That doesn’t look like an email address.',
  'weak-password': 'Use at least 8 characters, and avoid common passwords.',
  exists: 'There’s already an account with that email. Try logging in.',
  invalid: 'Wrong email or password.',
  locked: 'Too many attempts. Try again in a few minutes.',
  code: 'That code didn’t work. Check it, or ask for a new one.',
  cooldown: 'A code was just sent. You can ask for another in a minute.',
  'too-many': 'Too many codes requested. Try again in an hour.',
  mail: 'We couldn’t send the email just now. Please try again.',
  network: 'You’re offline. Connect to the internet to do this.',
  off: 'Accounts aren’t switched on yet.',
  conflict: 'Something changed while syncing. Try again.',
  billing: 'Payments aren’t reachable just now. Please try again in a minute.',
  'billing-off': 'Parlons Pro isn’t available yet.',
  'already-pro': 'You already have Parlons Pro. Manage it from your account.',
  'no-billing': 'There’s no subscription on this account yet.',
};
export const accountError = (err) => (err instanceof ApiError ? ERRORS[err.code] || 'Something went wrong. Please try again.' : 'Something went wrong. Please try again.');

// --- Remember who's signed in, so the app still knows offline --------------------------------

function cache() {
  try {
    if (account.user) localStorage.setItem(CACHE_KEY, JSON.stringify({ user: account.user, entitlement: account.entitlement, usage: account.usage, billing: account.billing, lastSync: account.lastSync }));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    /* private mode: fine */
  }
}

function applyMe(data) {
  account.user = data.user || null;
  account.entitlement = data.entitlement || null;
  account.usage = data.usage || null;
  account.profile = data.profile || null;
  if (data.billing) account.billing = data.billing;
  if (data.profile?.last_sync_at) account.lastSync = Math.max(account.lastSync || 0, data.profile.last_sync_at);
}

export async function loadAccount() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached?.user) Object.assign(account, cached);
  } catch {
    /* ignore a corrupt cache */
  }
  emit();
  try {
    applyMe(await api('/api/me', { method: 'GET' }));
    account.available = true;
  } catch (err) {
    if (err.code === 'off') account.available = false;
    // Offline: keep whatever we remembered.
  }
  account.ready = true;
  cache();
  emit();
  if (account.user) {
    startSync();
    syncNow(); // every launch picks up what other devices saved
  }
}

// A fresh look at the plan and usage (after a trial ends, or a day's worth of AI messages).
export async function refreshAccount() {
  if (!account.user || !net.online) return;
  try {
    applyMe(await api('/api/me', { method: 'GET' }));
    cache();
    emit();
  } catch {
    /* offline or signed out: sync handles that */
  }
}

// --- Signing up, in and out ------------------------------------------------------------------

export const signup = (email, password) => api('/api/auth/signup', { body: { email, password } });
export const resendCode = (email, purpose = 'verify') => api('/api/auth/resend', { body: { email, purpose } });
export const forgotPassword = (email) => api('/api/auth/forgot', { body: { email } });

async function signedIn(data) {
  applyMe({ user: data.user, entitlement: data.entitlement });
  await adoptAccount(data.user);
  cache();
  emit();
  startSync();
  refreshAccount();
  return data;
}

export async function verify(email, code) {
  return signedIn(await api('/api/auth/verify', { body: { email, code } }));
}
export async function resetPassword(email, code, password) {
  return signedIn(await api('/api/auth/reset', { body: { email, code, password } }));
}
export async function login(email, password) {
  const data = await api('/api/auth/login', { body: { email, password } });
  return data.user ? signedIn(data) : data; // or { needsVerification: true }
}

// First sign-in on this device: bring the two copies together. If the progress on this
// device belongs to a different account, it's replaced by this account's instead.
async function adoptAccount(user) {
  let server = { state: null };
  try {
    server = await api('/api/sync', { method: 'GET' });
  } catch (err) {
    if (err.code === 'network') throw err;
  }
  const theirs = server.state ? { ...sanitizeState(server.state) } : null;
  const foreign = state.owner && state.owner !== user.id;
  if (foreign) replaceState(theirs || {}, { owner: user.id });
  else replaceState(theirs ? mergeState(state, theirs) : { ...state }, { owner: user.id });
  await syncNow();
}

export async function logout({ clearDevice = false } = {}) {
  await flushSync();
  try {
    await api('/api/auth/logout', { body: {} });
  } catch {
    /* offline: the cookie is cleared on this device below either way */
  }
  stopSync();
  account.user = account.entitlement = account.usage = account.profile = null;
  account.lastSync = null;
  cache();
  if (clearDevice) resetAll(); // also forgets which account the data belonged to
  emit();
}

export async function deleteAccount(password) {
  await api('/api/auth/delete', { body: { password } });
  stopSync();
  account.user = account.entitlement = account.usage = account.profile = null;
  cache();
  resetAll();
  emit();
}

// "Reset everything" while signed in has to clear the server copy too, or it would sync straight back.
export async function resetEverything() {
  if (account.user) {
    if (!net.online) throw new ApiError('network', 0);
    await api('/api/sync', { method: 'DELETE' });
    lastSent = '';
  }
  resetAll();
}

// --- Syncing -----------------------------------------------------------------------------------

let timer = null;
let inflight = null;
let again = false;
let lastSent = ''; // what the server last confirmed, as a comparable string
let pullTimer = null;
let bound = false;

const localKey = () => canon(sanitizeState(state));

export function syncNow() {
  if (!account.user || !net.online) return Promise.resolve();
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = (async () => {
    account.syncing = true;
    emit();
    try {
      const sent = sanitizeState(state);
      const data = await api('/api/sync', { body: { state: sent, today: today() } }); // today: for the streak friends see
      if (data.changed && data.state) replaceState(mergeState(state, data.state));
      lastSent = localKey();
      account.lastSync = Date.now();
      account.error = null;
      cache();
    } catch (err) {
      account.error = err.code;
      if (err.code === 'login') {
        // Signed out elsewhere (or the session expired). Keep their progress; ask them to log in again.
        account.user = null;
        cache();
      }
    } finally {
      account.syncing = false;
      inflight = null;
      emit();
      if (again) {
        again = false;
        scheduleSync();
      }
    }
  })();
  return inflight;
}

function scheduleSync(delay = SYNC_DELAY) {
  if (!account.user) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!net.online) return; // waits; the back-online handler syncs
    if (localKey() !== lastSent) syncNow();
  }, delay);
}

export async function flushSync() {
  clearTimeout(timer);
  if (account.user && net.online && localKey() !== lastSent) await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 3000))]);
}

function startSync() {
  if (!bound) {
    bound = true;
    onChange(() => scheduleSync());
    onNet((online) => online && account.user && syncNow());
    document.addEventListener('visibilitychange', () => {
      if (!account.user) return;
      if (document.visibilityState === 'hidden') flushSync();
      else syncNow();
    });
  }
  clearInterval(pullTimer);
  pullTimer = setInterval(() => document.visibilityState === 'visible' && account.user && syncNow(), PULL_EVERY);
}

function stopSync() {
  clearTimeout(timer);
  clearInterval(pullTimer);
}

// Email notification settings (src/notify.js).
// Parlons Pro: Stripe hosts the payment page and the page to manage or cancel; we only send the learner there.
export async function startCheckout(interval) {
  const { url } = await api('/api/billing/checkout', { body: { interval } });
  location.assign(url);
}
export async function openBillingPortal() {
  const { url } = await api('/api/billing/portal', { body: {} });
  location.assign(url);
}

export const loadNotify = () => api('/api/notify', { method: 'GET' });
export const saveNotify = (body) => api('/api/notify', { method: 'PATCH', body });
