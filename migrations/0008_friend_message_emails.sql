-- When a learner was last emailed about friends' messages, so they get at most one digest per
-- cooldown and never hear twice about the same messages.
ALTER TABLE notify_prefs ADD COLUMN last_friend_email_at INTEGER NOT NULL DEFAULT 0;
