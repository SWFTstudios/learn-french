// Issue reports and suggestions from learners, with an optional screenshot.
//
//   POST  /api/reports                 { kind: 'bug'|'idea', note, screen, appVersion, device, context, screenshot? }
//                                      screenshot is a data: URL (JPEG, PNG or WebP). Signed in or out.
//   GET   /api/reports?status=new      the owner's review list (admins only, see ADMIN_EMAILS)
//   GET   /api/reports/<id>/shot       a report's screenshot (admins only)
//   PATCH /api/reports/<id>            { status?, adminNote? } (admins only)
//
// Each new report is saved in D1 (migration 0010) and its screenshot in R2 under reports/<id>,
// then a short email goes to REPORTS_EMAIL (or the ADMIN_EMAILS) with a link to the review page.
// Until the migration is applied, sending answers 503 'update-pending'.

import { HttpError, json, readJson, clientIp } from './http.js';
import { randomToken, sha256Hex } from './crypto.js';
import { isAdmin } from './entitlement.js';
import { sniffImage } from '../public/js/profile-rules.js';
import { sendReportEmail } from './mail.js';

export const KINDS = ['bug', 'idea'];
export const STATUSES = ['new', 'fixing', 'done', 'wontfix'];
export const LIMITS = {
  note: 2000,
  adminNote: 2000,
  shotBytes: 1536 * 1024, // the app sends a ~150–400 KB JPEG; a photo from the library is shrunk first
  body: 2304 * 1024, // the JSON with the screenshot as base64 (4/3 of shotBytes) and room to spare
  perDay: 20, // reports one person (or one network, signed out) can send in a day
  emailsPerDay: 5, // of those, how many also email the owner (the rest are still saved)
  list: 200,
};
const DAY = 86_400_000;

const missing = (err) => /no such table/i.test(String(err?.message || err));
const shotKey = (id) => `reports/${id}`;
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

// Only plain, short fields survive: whatever else a client sends is dropped.
function cleanObject(v, keys, n = 300) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of keys) {
    const x = v[k];
    if (typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) out[k] = x;
    else if (typeof x === 'string' && x.trim()) out[k] = clip(x, n);
  }
  return out;
}
const DEVICE_KEYS = ['ua', 'platform', 'viewport', 'screen', 'dpr', 'theme', 'lang', 'online', 'standalone', 'tz'];
const CONTEXT_KEYS = ['where', 'roomId', 'messageId', 'messageText', 'mine', 'selection'];

// "data:image/jpeg;base64,…" → bytes, checked by their own signature (never SVG).
export function decodeShot(dataUrl) {
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new HttpError(400, 'bad-screenshot');
  let bytes;
  try {
    bytes = Uint8Array.from(atob(m[1].replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  } catch {
    throw new HttpError(400, 'bad-screenshot');
  }
  if (bytes.byteLength > LIMITS.shotBytes) throw new HttpError(413, 'screenshot-too-big');
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(400, 'bad-screenshot');
  return { bytes, type };
}

const shape = (r) => ({
  id: r.id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  email: r.email || null,
  signedIn: !!r.user_id,
  kind: r.kind,
  note: r.note,
  status: r.status,
  adminNote: r.admin_note || '',
  screen: r.screen,
  appVersion: r.app_version,
  device: safeJson(r.device),
  context: safeJson(r.context),
  shot: r.shot ? `/api/reports/${encodeURIComponent(r.id)}/shot` : null,
});
function safeJson(s) {
  try {
    return JSON.parse(s || '{}');
  } catch {
    return {};
  }
}

async function needAdmin(env, user) {
  if (!user) throw new HttpError(401, 'login');
  if (!isAdmin(user, env)) throw new HttpError(403, 'not-admin');
}

// The inbox that hears about new reports: REPORTS_EMAIL, else the owners in ADMIN_EMAILS.
export const reportInbox = (env) =>
  String(env.REPORTS_EMAIL || env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean)[0] || null;

async function createReport(env, request, user, ctx, now) {
  const body = await readJson(request, LIMITS.body);
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  if (!kind) throw new HttpError(400, 'bad-kind');
  const note = clip(body.note, LIMITS.note);
  const shot = body.screenshot ? decodeShot(body.screenshot) : null;
  if (!note && !shot) throw new HttpError(400, 'empty-report');

  const ipHash = await sha256Hex(`report:${clientIp(request)}`);
  let sentToday;
  try {
    sentToday = user
      ? await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created_at > ?').bind(user.id, now - DAY).first()
      : await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id IS NULL AND ip_hash = ? AND created_at > ?').bind(ipHash, now - DAY).first();
  } catch (err) {
    if (missing(err)) throw new HttpError(503, 'update-pending');
    throw err;
  }
  if ((sentToday?.n || 0) >= LIMITS.perDay) throw new HttpError(429, 'report-limit');

  const id = `r_${now.toString(36)}${randomToken(6)}`;
  let stored = false;
  if (shot && env.PROGRESS) {
    await env.PROGRESS.put(shotKey(id), shot.bytes, { httpMetadata: { contentType: shot.type } });
    stored = true;
  }
  const report = {
    id,
    created_at: now,
    updated_at: now,
    user_id: user?.id || null,
    email: user?.email || null,
    ip_hash: ipHash,
    kind,
    note,
    status: 'new',
    admin_note: '',
    screen: clip(body.screen, 200),
    app_version: clip(body.appVersion, 60),
    device: JSON.stringify(cleanObject(body.device, DEVICE_KEYS)),
    context: JSON.stringify(cleanObject(body.context, CONTEXT_KEYS, 1000)),
    shot: stored ? 1 : 0,
  };
  const cols = Object.keys(report);
  await env.DB.prepare(`INSERT INTO reports (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .bind(...cols.map((c) => report[c]))
    .run();

  // Let the owner know. Sending never holds up (or fails) the learner's report.
  const to = reportInbox(env);
  if (to && env.EMAIL && (sentToday?.n || 0) < LIMITS.emailsPerDay) {
    const base = String(env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
    const send = sendReportEmail(env, to, shape(report), `${base}/#/admin/reports?id=${encodeURIComponent(id)}`).catch((e) => console.error('report email failed', e?.message || e));
    if (ctx?.waitUntil) ctx.waitUntil(send);
    else await send;
  }
  return json({ ok: true, id }, 201);
}

async function listReports(env, url) {
  const status = url.searchParams.get('status');
  const where = STATUSES.includes(status) ? 'WHERE status = ?' : '';
  let rows, counts;
  try {
    const stmt = env.DB.prepare(`SELECT * FROM reports ${where} ORDER BY created_at DESC LIMIT ${LIMITS.list}`);
    rows = (await (where ? stmt.bind(status) : stmt).all()).results || [];
    counts = (await env.DB.prepare('SELECT status, COUNT(*) AS n FROM reports GROUP BY status').all()).results || [];
  } catch (err) {
    if (missing(err)) throw new HttpError(503, 'update-pending');
    throw err;
  }
  return json({ reports: rows.map(shape), counts: Object.fromEntries(STATUSES.map((s) => [s, counts.find((c) => c.status === s)?.n || 0])) });
}

async function updateReport(env, request, id, now) {
  const body = await readJson(request, 8 * 1024);
  const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Not found');
  if (body.status !== undefined && !STATUSES.includes(body.status)) throw new HttpError(400, 'bad-status');
  const status = body.status ?? row.status;
  const adminNote = body.adminNote !== undefined ? clip(body.adminNote, LIMITS.adminNote) : row.admin_note;
  await env.DB.prepare('UPDATE reports SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').bind(status, adminNote, now, id).run();
  return json({ report: shape({ ...row, status, admin_note: adminNote, updated_at: now }) });
}

async function shotResponse(env, id) {
  const obj = env.PROGRESS && (await env.PROGRESS.get(shotKey(id)));
  if (!obj) throw new HttpError(404, 'Not found');
  const bytes = await obj.arrayBuffer();
  const type = sniffImage(new Uint8Array(bytes));
  if (!type) throw new HttpError(404, 'Not found');
  return new Response(bytes, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'inline',
    },
  });
}

export async function handleReports(env, request, url, user, ctx, now = Date.now()) {
  const rest = url.pathname.slice('/api/reports'.length).split('/').filter(Boolean).map(decodeURIComponent);
  if (!rest.length) {
    if (request.method === 'POST') return createReport(env, request, user, ctx, now);
    if (request.method === 'GET') {
      await needAdmin(env, user);
      return listReports(env, url);
    }
    throw new HttpError(405, 'Method not allowed');
  }
  await needAdmin(env, user);
  const [id, sub] = rest;
  if (sub === 'shot' && request.method === 'GET' && rest.length === 2) return shotResponse(env, id);
  if (!sub && request.method === 'PATCH') return updateReport(env, request, id, now);
  throw new HttpError(404, 'Not found');
}
