# Pricing and AI cost decisions

## Parlons Pro: $14.99 a month or $99 a year (December 2026)

**Measured cost per AI call** (production `usage_events`, 1–5 Dec 2026): a Haiku chat turn costs about $0.0011, friend-chat coaching $0.0012, an AI dictionary entry $0.0003. Opus features cost far more: a scene about $0.08, the placement report $0.05, and "say it naturally" and the pattern spotter roughly $0.03–$0.06.

| Learner | A month of use | AI cost |
| --- | --- | --- |
| Light | ~150 chat turns, 5 Opus calls | ~$0.45 |
| Typical | ~550 chat turns, 100 friend coachings, 20 Opus calls | ~$1.75 |
| Heavy | ~2,400 chat turns, 100 Opus calls | ~$8 |

Fixed costs: Workers Paid $5/month, plus the dictionary background job at about $0.12 a day. Stripe takes 2.9% + 30¢ per payment plus 0.7% for Billing ($0.84 on $14.99, $3.86 on $99).

Market, late 2026: Duolingo Super $9.99/mo or $79.99/yr; Babbel and Busuu ~$14/mo; Praktika $15–20/mo; Speak $18/mo or $84/yr, Speak Premium Plus $40/mo or $165/yr.

**Decision:** $14.99/mo, $99/yr (save 45%). A typical subscriber leaves about $12 a month (≈80% margin); a heavy one still about $6. The floor is about $6.99; below that heavy users lose money. A bolder value price, $19.99/mo or $129/yr, sits next to Speak once there are testimonials.

**Fair use:** Pro and gifted time pause the AI for the rest of a calendar month after `PRO_MONTHLY_AI_USD` ($10) of our AI cost, which protects yearly plans from the few heaviest users. Chat alone rarely gets near it.

**How billing works:** Stripe Checkout (subscription mode) from the account page; the webhook at `/api/stripe/webhook` is the only thing that sets `plan = 'pro'` and `paid_until` (end of the paid period plus 3 days' grace). Subscribing during the 7-day trial keeps the trial: the first charge is when it ends. "Manage subscription" opens Stripe's customer portal. Deleting an account cancels its subscription first. Golden-ticket free time is `users.free_until`, given by an admin with `POST /api/billing/gift { email, days }`.

**Turning it on:** apply `migrations/0011_billing.sql`, then set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (`npx wrangler secret put …`). In Stripe, add a webhook endpoint for `https://parlons.swftstudios.com/api/stripe/webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.paid`, and save the customer portal settings once (Settings → Billing → Customer portal). The Pro prices are created in Stripe automatically on the first checkout (lookup keys `parlons_pro_month_1499` and `parlons_pro_year_9900`).

---

The rest of this page is the original estimate from before chat moved to Haiku, kept for reference.

What the AI features cost to run, the limits that protect your budget, and a recommended way to charge. The numbers are **estimates** from real prompt sizes (captured from the app) and Anthropic's published prices. Every AI call is now recorded in the `usage_events` table, so after about a week of real use you can replace the estimates with facts (queries at the bottom).

## What one AI call costs

Prices per million tokens: **Sonnet 5.5** $2 in / $10 out (cache reads $0.10), **Opus 5.5** $4 / $20 (cache reads $0.20), **Haiku 5.5** $0.10 / $0.50.

| Action | Model | Typical cost |
| --- | --- | --- |
| One chat message (the coach replies, with feedback) | Sonnet 5.5 | **$0.008 – $0.017** |
| "Say it naturally" rewrite | Opus 5.5 | $0.021 – $0.035 |
| Pattern spotter | Opus 5.5 | $0.034 – $0.048 |
| Explain a selection | Sonnet 5.5 | $0.003 – $0.009 |
| Placement conversation (about 16 turns plus the report) | Sonnet + Opus | **$0.18 – $0.24** |

The low end assumes prompt caching hits (the instructions are re-read at a tenth of the price). **Output tokens are the main cost**: a chat reply is roughly 700 tokens (reply, feedback, reply ideas, a little thinking) and output costs five times input.

## What a learner costs per month

| Learner | Usage | With Sonnet chat | If chat moved to Haiku 5.5 |
| --- | --- | --- | --- |
| Light | ~200 messages, a few rewrites, 1 placement | $2 – $4 | ~$0.80 |
| Regular | ~500 messages, 25 rewrites, 2 placements | $5 – $10 | ~$1.80 |
| Heavy | ~1,200 messages, 60 rewrites, 4 placements | $12 – $23 | ~$4 |

So with Sonnet as the chat model, a $10-a-month subscription would lose money on heavy users and barely break even on regular ones. **The cheapest big lever is the chat model**: Haiku 5.5 is roughly 20× cheaper per message. Before switching, try it for trial users and compare the French quality (it is not wired in yet; it's a one-line model change in `src/claude.js` plus a check that its replies still follow the coach's JSON format and level).

Other levers, in order of payoff: shorter coach replies (fewer output tokens), keeping prompt-cache hits high, and the offline mode on the roadmap (practice from the learner's own saved vocabulary with no model call at all).

## The free trial, and what it can cost you

Set in `wrangler.jsonc` (all editable without code changes):

| Setting | Now | Meaning |
| --- | --- | --- |
| `TRIAL_DAYS` | 7 | Days of free AI from the moment the email is verified. Everything else in the app stays free forever. |
| `TRIAL_DAILY_AI_CALLS` | 40 | AI messages per day during the trial. |
| `DAILY_BUDGET_USD` | 5 | Hard stop: when the whole app's AI spend reaches this in a day, AI pauses until tomorrow. |

- **Typical trial:** $0.50 – $0.90 (about 30 messages, a placement test, a few rewrites).
- **Worst case per trial** (someone sends the maximum every day, all uncached): about **$2**.
- **Worst case for the whole app per day:** $5, because of the budget stop. That's about $150 a month at the absolute ceiling, and you can also set a monthly spend limit in the Claude Console as a second safety net.
- **Free-trial farming** (making many accounts) is limited by email verification (one trial per verified email), a limit of 10 sign-up/login/code requests a minute per IP, and the daily budget stop. If you see abuse in the data, the next step is a captcha on sign-up.

## The API key per user idea

I'd advise against issuing each learner their own Anthropic API key:

- Anthropic API keys are created in the Console by an admin, not on demand from your app, and a key handed to a browser can be copied and used outside your app.
- You don't need it. Every AI call already passes through your Worker, which knows exactly who is signed in. The Worker records the tokens and cost per user per call (`usage_events`), which is the same per-user tracking a personal key would give, without the leak risk. Billing runs off that table.

## Recommended way to charge (to confirm with real data)

You said people would **pay in advance**, which fits **prepaid credit** best, so the app is built for it:

- Each account has a `credit_micros` balance (millionths of a dollar). While someone is on credit, every AI call deducts `cost × CREDIT_MARKUP` (set to 2). AI stops when the balance reaches zero. Nothing is owed afterwards, so there's no bill to chase and no surprise charges for the learner.
- **Packs** such as $5 / $10 / $20. At a 2× markup a $10 pack covers $5 of real cost: about 400 – 600 Sonnet chat messages, or about 6,000 on Haiku.
- A 2× markup gives roughly a 50% gross margin, about 44% after card fees (Stripe charges about 2.9% + $0.30, which is about $0.59 on $10). With Haiku chat you could use a smaller markup and still be profitable, so packs go further and feel cheaper.
- A **subscription** can sit on top later (for example $9 a month including a fixed number of messages, drawn from the same meter). Decide that once real usage data exists.

Payments (Stripe checkout and webhooks that add to `credit_micros` or set `plan='pro'`) are the next step. Until then you can grant access by hand (below).

## Checking real numbers

Run these with `npx wrangler d1 execute parlons-db --remote --command "…"`:

```sql
-- Spend per day, last 14 days
SELECT day, COUNT(*) AS calls, ROUND(SUM(cost_micros)/1e6, 2) AS usd FROM usage_events GROUP BY day ORDER BY day DESC LIMIT 14;

-- Average cost per call by route and model (replace the estimates above with these)
SELECT route, model, COUNT(*) AS calls, ROUND(AVG(cost_micros)/1e6, 4) AS avg_usd, ROUND(AVG(output_tokens)) AS avg_out, ROUND(AVG(cache_read_tokens)) AS avg_cached FROM usage_events GROUP BY route, model;

-- Top spenders, last 7 days
SELECT u.email, COUNT(*) AS calls, ROUND(SUM(e.cost_micros)/1e6, 2) AS usd FROM usage_events e JOIN users u ON u.id = e.user_id WHERE e.day >= date('now', '-7 day') GROUP BY u.id ORDER BY usd DESC LIMIT 20;

-- Give someone 30 days of full AI access
UPDATE users SET plan = 'pro', paid_until = (strftime('%s', 'now', '+30 day') * 1000) WHERE email = 'someone@example.com';

-- Give someone $5 of credit
UPDATE users SET credit_micros = credit_micros + 5000000 WHERE email = 'someone@example.com';
```

If `avg_cached` is low next to the size of the instructions, prompt caching isn't hitting and there's an easy saving to find.

## Infrastructure cost

Accounts, sync and storage run on Cloudflare D1, R2 and Workers. At this scale they sit within Cloudflare's free or low tiers: a sync is one small object write plus a few database writes. I could not check Cloudflare Email Service pricing from here, so look at the Email Service page in the dashboard for what verification emails will cost per thousand.
