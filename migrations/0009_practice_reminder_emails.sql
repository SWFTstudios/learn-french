-- When a learner was last sent a practice reminder, so reminders are spaced out.
ALTER TABLE notify_prefs ADD COLUMN last_practice_email_at INTEGER NOT NULL DEFAULT 0;
