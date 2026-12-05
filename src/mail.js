// Verification and password-reset emails, sent through Cloudflare Email Service
// (the `send_email` binding named EMAIL; no API key needed).

import { HttpError } from './http.js';

export const MAIL_FROM = { email: 'no-reply@parlons.swftstudios.com', name: 'Parlons' };

const COPY = {
  verify: { subject: (c) => `${c} is your Parlons verification code`, lead: 'Welcome to Parlons! Enter this code to confirm your email and finish creating your account.' },
  reset: { subject: (c) => `${c} is your Parlons password reset code`, lead: 'Enter this code to choose a new password for your Parlons account.' },
};

export function codeMessage(purpose, code) {
  const { subject, lead } = COPY[purpose];
  const text = `${lead}\n\nYour code: ${code}\n\nIt expires in 10 minutes. If you didn't ask for this, you can ignore this email.\n\n— Parlons`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f0ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e0f14">
<div style="max-width:440px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">parlons</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 20px">${lead}</p>
<p style="font-size:36px;letter-spacing:10px;font-weight:700;margin:0 0 20px;padding:16px 0;text-align:center;background:#fbfaf7;border-radius:14px">${code}</p>
<p style="font-size:14px;line-height:1.5;color:#72737d;margin:0">It expires in 10 minutes. If you didn't ask for this, you can ignore this email.</p>
</div></body></html>`;
  return { subject: subject(code), text, html };
}

export async function sendCodeEmail(env, to, purpose, code) {
  if (!env.EMAIL) throw new HttpError(503, 'mail');
  const from = env.MAIL_FROM ? { email: env.MAIL_FROM, name: 'Parlons' } : MAIL_FROM;
  try {
    await env.EMAIL.send({ from, to, ...codeMessage(purpose, code) });
  } catch (err) {
    // Never log the code or the address: just that sending failed, and why.
    console.error('Email send failed', err?.code || '', err?.message || err);
    throw new HttpError(502, 'mail');
  }
}

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// "Ada invited you to practise French together." The name is checked when it's set (letters,
// numbers and a little punctuation, no links) and escaped here as well.
export function inviteMessage(name, link) {
  const subject = `${name} invited you to practise French on Parlons`;
  const lead = `${name} wants to practise French with you. Text each other in French on Parlons: the app highlights the phrases you're learning as you go, gives each of you private tips on your own messages, and counts your XP and streak.`;
  const text = `${lead}\n\nAccept the invite: ${link}\n\nThis invite is just for you and works once, for 14 days. Nothing happens unless you accept. You'll need a free account. If you don't know ${name}, you can ignore this email.\n\n— Parlons`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f0ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e0f14">
<div style="max-width:440px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">parlons</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escHtml(lead)}</p>
<p style="margin:0 0 24px"><a href="${escHtml(link)}" style="display:inline-block;background:#2338ff;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Accept the invite</a></p>
<p style="font-size:14px;line-height:1.5;color:#72737d;margin:0">This invite is just for you and works once, for 14 days. Nothing happens unless you accept. You'll need a free account. If you don't know ${escHtml(name)}, you can ignore this email.</p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendInviteEmail(env, to, name, link) {
  if (!env.EMAIL) throw new HttpError(503, 'mail');
  const from = env.MAIL_FROM ? { email: env.MAIL_FROM, name: 'Parlons' } : MAIL_FROM;
  try {
    await env.EMAIL.send({ from, to, ...inviteMessage(name, link) });
  } catch (err) {
    console.error('Invite email failed', err?.code || '', err?.message || err);
    throw new HttpError(502, 'mail');
  }
}

// "Ada sent you 2 messages." A digest, and it never includes what the messages say.
// `senders` is [{ name, count }]; `settingsLink` opens Settings → Notifications.
export function friendMessagesMessage(senders, appLink, settingsLink) {
  const total = senders.reduce((n, s) => n + s.count, 0);
  const names = senders.map((s) => s.name);
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  const subject = `${who} wrote to you on Parlons`;
  const lead = `You have ${total} new ${total === 1 ? 'message' : 'messages'} from ${who}.`;
  const text = `${lead}\n\nOpen Parlons to read and reply: ${appLink}\n\nYou're getting this because you allowed emails about messages from friends. Turn it off any time: ${settingsLink}\n\n— Parlons`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f0ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e0f14">
<div style="max-width:440px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">parlons</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escHtml(lead)}</p>
<p style="margin:0 0 24px"><a href="${escHtml(appLink)}" style="display:inline-block;background:#2338ff;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Read and reply</a></p>
<p style="font-size:14px;line-height:1.5;color:#72737d;margin:0">You're getting this because you allowed emails about messages from friends. <a href="${escHtml(settingsLink)}" style="color:#72737d">Turn it off</a> any time.</p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendFriendMessagesEmail(env, to, senders, appLink, settingsLink) {
  if (!env.EMAIL) throw new HttpError(503, 'mail');
  const from = env.MAIL_FROM ? { email: env.MAIL_FROM, name: 'Parlons' } : MAIL_FROM;
  try {
    await env.EMAIL.send({ from, to, ...friendMessagesMessage(senders, appLink, settingsLink) });
  } catch (err) {
    console.error('Friend message email failed', err?.code || '', err?.message || err);
    throw new HttpError(502, 'mail');
  }
}

// "Your 5-day streak is waiting." One short nudge; `streak` is the current run (0 or 1 means none worth mentioning).
export function practiceReminderMessage(streak, appLink, settingsLink) {
  const hasStreak = streak >= 2;
  const subject = hasStreak ? `Keep your ${streak}-day streak going` : 'A few minutes of French today?';
  const lead = hasStreak
    ? `You're on a ${streak}-day streak. A few minutes today keeps it going.`
    : 'A few minutes of French today keeps your progress fresh.';
  const text = `${lead}\n\nPick up where you left off: ${appLink}\n\nYou're getting this because you allowed practice reminders. Turn it off any time: ${settingsLink}\n\n— Parlons`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f0ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e0f14">
<div style="max-width:440px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">parlons</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escHtml(lead)}</p>
<p style="margin:0 0 24px"><a href="${escHtml(appLink)}" style="display:inline-block;background:#2338ff;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Practise now</a></p>
<p style="font-size:14px;line-height:1.5;color:#72737d;margin:0">You're getting this because you allowed practice reminders. <a href="${escHtml(settingsLink)}" style="color:#72737d">Turn it off</a> any time.</p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendPracticeReminderEmail(env, to, streak, appLink, settingsLink) {
  if (!env.EMAIL) throw new HttpError(503, 'mail');
  const from = env.MAIL_FROM ? { email: env.MAIL_FROM, name: 'Parlons' } : MAIL_FROM;
  try {
    await env.EMAIL.send({ from, to, ...practiceReminderMessage(streak, appLink, settingsLink) });
  } catch (err) {
    console.error('Practice reminder email failed', err?.code || '', err?.message || err);
    throw new HttpError(502, 'mail');
  }
}

// "New bug report: the chat won't scroll…" to the owner's inbox, with a link to the review page.
// Everything the learner wrote is escaped; the screenshot stays on the review page.
export function reportMessage(r, link) {
  const label = r.kind === 'bug' ? 'Bug report' : 'Suggestion';
  const first = (r.note || '(screenshot only)').split('\n')[0];
  const subject = `New ${label.toLowerCase()}: ${first.length > 60 ? `${first.slice(0, 58)}…` : first}`;
  const from = r.email || 'someone who isn’t signed in';
  const facts = [
    ['From', from],
    ['Screen', r.screen ? `#${r.screen}` : '—'],
    ['App', r.appVersion || '—'],
    ['Device', [r.device?.platform, r.device?.viewport, r.device?.theme].filter(Boolean).join(' · ') || '—'],
    ...(r.context?.messageText ? [['Message', r.context.messageText]] : []),
    ['Screenshot', r.shot ? 'Yes, on the review page' : 'No'],
  ];
  const text = `${label} from ${from}\n\n${r.note || '(no note)'}\n\n${facts.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReview it: ${link}\n\n— Parlons`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f0ea;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e0f14">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">parlons</p>
<p style="font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#72737d;margin:0 0 8px">${escHtml(label)}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 20px;white-space:pre-wrap">${escHtml(r.note || '(no note)')}</p>
<table style="font-size:14px;line-height:1.5;margin:0 0 24px;border-collapse:collapse">${facts.map(([k, v]) => `<tr><td style="color:#72737d;padding:2px 16px 2px 0;vertical-align:top">${escHtml(k)}</td><td style="padding:2px 0">${escHtml(v)}</td></tr>`).join('')}</table>
<p style="margin:0"><a href="${escHtml(link)}" style="display:inline-block;background:#2338ff;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px">Review the report</a></p>
</div></body></html>`;
  return { subject, text, html };
}

export async function sendReportEmail(env, to, report, link) {
  if (!env.EMAIL) throw new HttpError(503, 'mail');
  const from = env.MAIL_FROM ? { email: env.MAIL_FROM, name: 'Parlons' } : MAIL_FROM;
  // Replies go straight to the learner when they were signed in.
  const replyTo = report.email ? { replyTo: report.email } : {};
  try {
    await env.EMAIL.send({ from, to, ...replyTo, ...reportMessage(report, link) });
  } catch (err) {
    console.error('Report email failed', err?.code || '', err?.message || err);
    throw new HttpError(502, 'mail');
  }
}
