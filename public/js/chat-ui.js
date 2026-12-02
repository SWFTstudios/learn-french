// Small pure helpers for the chat screens: filtering the inbox, labelling days, and the clock
// time shown inside a bubble. No DOM, so they can be tested.

export const FILTERS = [
  ['all', 'All'],
  ['unread', 'Unread'],
  ['friends', 'Friends'],
  ['groups', 'Groups'],
];

const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// rows: conversations as in conversationList(): { kind: 'friend' | 'group', name, username?, unread, lastText?, members? }.
export function matchesFilter(c, f) {
  if (f === 'unread') return (c.unread || 0) > 0;
  if (f === 'friends') return c.kind !== 'group';
  if (f === 'groups') return c.kind === 'group';
  return true;
}

export function matchesQuery(c, q) {
  const needle = fold(q);
  if (!needle) return true;
  return [c.name, c.username, c.lastText, ...(c.members || [])].some((x) => fold(x).includes(needle));
}

export const filterConversations = (rows, { q = '', f = 'all' } = {}) => rows.filter((c) => matchesFilter(c, f) && matchesQuery(c, q));

export const filterCounts = (rows) => Object.fromEntries(FILTERS.map(([id]) => [id, rows.filter((c) => matchesFilter(c, id)).length]));

const startOfDay = (ts) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

// "Today", "Yesterday", the weekday for the last week, otherwise "12 Mar" (with the year if it differs).
export function dayLabel(ts, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const d = new Date(ts);
  if (days > 1 && days < 7) return d.toLocaleDateString('en', { weekday: 'long' });
  return d.toLocaleDateString('en', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
}

export const timeLabel = (ts) => (ts ? new Date(ts).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false }) : '');

// The messages as HTML with a "Today" / "Yesterday" divider wherever the day changes.
export function withDayDividers(messages, render, now = Date.now()) {
  let last = null;
  let out = '';
  for (const m of messages) {
    const day = m.at ? startOfDay(m.at) : last;
    if (m.at && day !== last) {
      out += `<p class="day-sep"><span>${dayLabel(m.at, now)}</span></p>`;
      last = day;
    }
    out += render(m);
  }
  return out;
}
