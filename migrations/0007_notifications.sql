-- Email notification settings. Nothing optional is emailed until the learner has allowed it
-- (email_consent_at is set), and then only the kinds they switched on. Sign-in codes and invites
-- they ask us to send are not optional and do not depend on this.
CREATE TABLE notify_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_consent_at INTEGER,
  friend_messages INTEGER NOT NULL DEFAULT 0,
  practice_reminders INTEGER NOT NULL DEFAULT 0
);
