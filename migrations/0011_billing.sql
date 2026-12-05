-- Parlons Pro subscriptions through Stripe, and free AI time given as a gift (the streak golden ticket).
ALTER TABLE users ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE users ADD COLUMN subscription_status TEXT;      -- Stripe's status: active, trialing, past_due, canceled…
ALTER TABLE users ADD COLUMN cancel_at_period_end INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN free_until INTEGER;            -- free AI access until this time (golden ticket), ms
CREATE INDEX users_stripe_customer ON users(stripe_customer_id);

-- Stripe may send the same event more than once; each one is applied only once.
CREATE TABLE stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at INTEGER NOT NULL
);
