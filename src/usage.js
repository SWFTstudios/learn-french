// What each AI call costs us, recorded per user. This is both the billing record and the
// data for choosing prices: after a week of real use, the totals here replace estimates.

// US dollars per million tokens. Because 1 dollar = 1,000,000 micro-dollars, a price per
// million tokens is exactly the number of micro-dollars per token.
export const PRICES = {
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  // Haiku 5.5 rates for prompts up to 100K tokens (every prompt this app sends is far shorter).
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
};
// A model we don't know (for example a fallback) is billed at the highest rate, never the lowest.
const WORST = { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 };

export function costMicros(model, usage = {}) {
  const p = PRICES[model] || WORST;
  const micros =
    (usage.input_tokens || 0) * p.input +
    (usage.output_tokens || 0) * p.output +
    (usage.cache_read_input_tokens || 0) * p.cacheRead +
    (usage.cache_creation_input_tokens || 0) * p.cacheWrite;
  return Math.ceil(micros);
}

export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// `calls` is what claudeJson pushed onto the request's meter: [{ model, usage }].
export async function recordUsage(env, { userId, route, calls, chargeCredit = false, now = Date.now() }) {
  if (!env.DB || !calls?.length) return 0;
  let total = 0;
  const stmts = calls.map(({ model, usage }) => {
    const cost = costMicros(model, usage);
    total += cost;
    return env.DB.prepare(
      'INSERT INTO usage_events (user_id, day, ts, route, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(userId || null, utcDay(now), now, route, model || null, usage?.input_tokens || 0, usage?.output_tokens || 0, usage?.cache_read_input_tokens || 0, usage?.cache_creation_input_tokens || 0, cost);
  });
  if (userId && chargeCredit) {
    const markup = Number(env.CREDIT_MARKUP) > 0 ? Number(env.CREDIT_MARKUP) : 2;
    stmts.push(env.DB.prepare('UPDATE users SET credit_micros = MAX(0, credit_micros - ?) WHERE id = ?').bind(Math.ceil(total * markup), userId));
  }
  await env.DB.batch(stmts);
  return total;
}

export async function dayTotals(env, day, userId = null) {
  const row = userId
    ? await env.DB.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(cost_micros), 0) AS cost FROM usage_events WHERE day = ? AND user_id = ?').bind(day, userId).first()
    : await env.DB.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(cost_micros), 0) AS cost FROM usage_events WHERE day = ?').bind(day).first();
  return { calls: row?.calls || 0, costMicros: row?.cost || 0 };
}

export async function monthTotals(env, userId, now = Date.now()) {
  const first = `${utcDay(now).slice(0, 7)}-01`;
  const row = await env.DB.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(cost_micros), 0) AS cost FROM usage_events WHERE user_id = ? AND day >= ?').bind(userId, first).first();
  return { calls: row?.calls || 0, costMicros: row?.cost || 0 };
}
