-- Parlons accounts, progress summaries and AI usage. Full progress documents live in R2;
-- this database holds what needs querying: who people are, what they may use, what it cost.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  pw_hash TEXT NOT NULL,                 -- pbkdf2-sha256$iterations$salt$hash
  created_at INTEGER NOT NULL,           -- ms since epoch
  verified_at INTEGER,
  trial_ends_at INTEGER,                 -- set when the email is verified
  plan TEXT NOT NULL DEFAULT 'free',     -- 'free' | 'pro'
  paid_until INTEGER,                    -- pro access end (NULL = no end)
  credit_micros INTEGER NOT NULL DEFAULT 0, -- prepaid AI credit, millionths of a US dollar
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  last_login_at INTEGER
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                   -- SHA-256 of the cookie token (the token itself is never stored)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  ua TEXT
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE email_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,                 -- 'verify' | 'reset'
  code_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX email_codes_user ON email_codes(user_id, purpose, created_at);

-- A small, queryable summary of each learner (the full progress document is in R2).
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level TEXT,
  native_language TEXT,
  xp_total INTEGER NOT NULL DEFAULT 0,
  cards_learned INTEGER NOT NULL DEFAULT 0,
  vocab_size INTEGER NOT NULL DEFAULT 0,
  state_rev INTEGER NOT NULL DEFAULT 0,
  state_bytes INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER,
  last_snapshot_day TEXT
);

-- One row per AI call: the raw material for billing and for choosing prices.
CREATE TABLE usage_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,                          -- NULL for owner-code calls
  day TEXT NOT NULL,                     -- YYYY-MM-DD (UTC)
  ts INTEGER NOT NULL,
  route TEXT NOT NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0 -- what the call cost us, millionths of a US dollar
);
CREATE INDEX usage_user_day ON usage_events(user_id, day);
CREATE INDEX usage_day ON usage_events(day);
