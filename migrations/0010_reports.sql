-- Issue reports and suggestions sent from the app ("Report an issue" in You, or a long press on a
-- chat message). The screenshot, if any, is in R2 under reports/<id>. Reviewed on #/admin/reports.
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  user_id TEXT,              -- null when sent signed out
  email TEXT,                -- the reporter's address at the time, so we can write back
  ip_hash TEXT NOT NULL,     -- for the per-day cap on signed-out reports; never the address itself
  kind TEXT NOT NULL,        -- 'bug' | 'idea'
  note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new', -- 'new' | 'fixing' | 'done' | 'wontfix'
  admin_note TEXT NOT NULL DEFAULT '',
  screen TEXT NOT NULL DEFAULT '',     -- the app address they were on, e.g. /friends/g-abc
  app_version TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '{}',   -- JSON: browser, screen size, theme, language, online
  context TEXT NOT NULL DEFAULT '{}',  -- JSON: the chat message it is about, if any
  shot INTEGER NOT NULL DEFAULT 0      -- 1 when a screenshot is stored
);
CREATE INDEX IF NOT EXISTS reports_by_status ON reports (status, created_at);
CREATE INDEX IF NOT EXISTS reports_by_user ON reports (user_id, created_at);
CREATE INDEX IF NOT EXISTS reports_by_ip ON reports (ip_hash, created_at);
