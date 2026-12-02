// Friends on this device: talking to /api/friends and /api/rooms, and keeping an eye on
// unread messages (a gentle check every minute while the app is open and you're signed in).

import { account, onAccount, ApiError } from './account.js';
import { net, onNet, reportFailure } from './connectivity.js';
import { today } from './store.js';

const PENDING_INVITE = 'learn-french:invite';
const CHECK_EVERY = 60_000;

export const social = { ready: false, needsUpdate: false, me: null, friends: [], groups: [], invites: [], unread: 0, error: null, feed: null };
const subscribers = new Set();
export const onSocial = (fn) => (subscribers.add(fn), () => subscribers.delete(fn));
const emit = () => subscribers.forEach((fn) => fn(social));

// Your profile: any of { name, username, shareTips }. Resolves to { me }.
export const saveProfile = (fields) => socialApi('/api/friends/profile', { body: fields });
export const removePhoto = () => socialApi('/api/friends/avatar', { method: 'DELETE' });

// Your profile photo: the (already shrunk) image itself is the request body.
export async function uploadPhoto(blob) {
  if (!net.online) throw new ApiError('network', 0);
  let res;
  try {
    res = await fetch('/api/friends/avatar', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
  } catch {
    reportFailure();
    throw new ApiError('network', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'connection', res.status, data);
  return data;
}

export async function socialApi(path, { method = 'POST', body } = {}) {
  if (!net.online) throw new ApiError('network', 0);
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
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
  'bad-name': 'Use 2–24 letters or numbers (no links).',
  'username-short': 'A username needs at least 3 characters.',
  'username-long': 'A username can be at most 20 characters.',
  'bad-username': 'Use letters, numbers, “_” or “.”, starting with a letter (no spaces).',
  'username-reserved': 'That username isn’t available. Try another.',
  'username-taken': 'Someone already has that username. Try another.',
  'update-pending': 'This is being switched on: Parlons is finishing an update. Try again in a few minutes.',
  'bad-photo': 'That file isn’t a picture we can use. Try a JPEG or PNG.',
  'photo-too-big': 'That photo is too big. Try a smaller one.',
  unchanged: 'That’s the same as before. Change something first.',
  'too-many-edits': 'You’ve rewritten this message as many times as you can.',
  'no-message': 'That message isn’t available any more.',
  'name-needed': 'Choose the name your friends will see first.',
  'invite-invalid': 'This invite has already been used, was cancelled or has expired. Ask your friend for a new one.',
  'too-many-invites': 'You have 50 invites waiting for an answer. Cancel some first.',
  'no-invite': 'That invite isn’t waiting any more.',
  'invite-self': 'That’s your own invite. Send it to a friend instead.',
  'invite-limit': 'That’s 10 invite emails today. You can still share your link.',
  'too-many-friends': 'You’ve reached the friend limit.',
  'bad-email': 'That doesn’t look like an email address.',
  'no-room': 'This conversation isn’t available any more.',
  empty: 'Write something first.',
  'bad-group-name': 'Give the group a name (up to 40 characters, no links).',
  'group-needs-friends': 'Pick at least one friend.',
  'group-full': 'That group is full (20 people).',
  'too-many-groups': 'You’re in 50 groups already. Leave one first.',
  'no-activity': 'That isn’t available any more.',
  'too-long': 'That message is too long. Try something shorter.',
  mail: 'We couldn’t send the email just now. Please try again.',
  login: 'Log in to talk with friends.',
  network: 'You’re offline. Messages need a connection.',
  off: 'Friends aren’t switched on on this server yet.',
};
export const socialError = (err) => {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (ERRORS[err.code]) return ERRORS[err.code];
  return err.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Something went wrong. Please try again.';
};

export async function refreshFriends() {
  if (!account.ready) return social; // we don't know who's signed in yet: startSocial asks again once we do
  if (!account.user) {
    Object.assign(social, { ready: true, me: null, friends: [], groups: [], invites: [], unread: 0, feed: null });
    emit();
    return social;
  }
  try {
    const data = await socialApi(`/api/friends?today=${today()}`, { method: 'GET' }); // today: to age friends' streaks
    Object.assign(social, { ready: true, needsUpdate: !!data.needsUpdate, me: data.me, friends: data.friends, groups: data.groups || [], invites: data.invites || [], unread: data.unread, error: null });
  } catch (err) {
    social.error = err.code;
    social.ready = true;
  }
  emit();
  return social;
}

// An invite opened while signed out is remembered until the learner has an account.
export const rememberInvite = (code) => {
  try {
    localStorage.setItem(PENDING_INVITE, code);
  } catch {
    /* private mode */
  }
};
export const pendingInvite = () => {
  try {
    return localStorage.getItem(PENDING_INVITE);
  } catch {
    return null;
  }
};
export const forgetInvite = () => {
  try {
    localStorage.removeItem(PENDING_INVITE);
  } catch {
    /* fine */
  }
};

export const inviteLink = (code) => `${location.origin}/#/invite/${code}`;

let timer = null;
export function startSocial() {
  const check = () => document.visibilityState === 'visible' && account.user && net.online && refreshFriends();
  onAccount(() => {
    if (account.ready && !social.ready) refreshFriends();
    if (!account.user && social.friends.length) refreshFriends();
    // Signed in after opening an invite: take them back to it.
    const code = pendingInvite();
    if (account.user && code && !location.hash.startsWith('#/invite/')) location.hash = `#/invite/${code}`;
  });
  onNet((online) => online && check());
  document.addEventListener('visibilitychange', check);
  clearInterval(timer);
  timer = setInterval(check, CHECK_EVERY);
}
