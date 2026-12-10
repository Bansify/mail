CREATE TABLE IF NOT EXISTS mail_settings (
  username        TEXT PRIMARY KEY,
  retention_limit INTEGER NOT NULL DEFAULT 500,
  quota_bytes     INTEGER NOT NULL DEFAULT 52428800,
  updated_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mail_messages (
  id            TEXT PRIMARY KEY,
  to_username   TEXT NOT NULL,
  from_email    TEXT NOT NULL,
  from_name     TEXT,
  to_email      TEXT,
  cc_emails     TEXT NOT NULL DEFAULT '[]',
  bcc_emails    TEXT NOT NULL DEFAULT '[]',
  subject       TEXT,
  snippet       TEXT,
  body_text     TEXT,
  body_html     TEXT,
  body_gzip     BLOB,
  size_bytes    INTEGER NOT NULL DEFAULT 0,
  attachments   TEXT NOT NULL DEFAULT '[]',
  folder        TEXT NOT NULL DEFAULT 'inbox' CHECK (folder IN ('inbox', 'sent', 'drafts', 'archive', 'trash')),
  is_read       INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  is_starred    INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  provider_id   TEXT,
  received_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_mail_user_folder
  ON mail_messages (to_username, folder, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_user_unread
  ON mail_messages (to_username, is_read, folder);
CREATE INDEX IF NOT EXISTS idx_mail_user_size
  ON mail_messages (to_username, size_bytes);
CREATE INDEX IF NOT EXISTS idx_mail_user_starred
  ON mail_messages (to_username, is_starred, received_at DESC) WHERE is_starred = 1;
CREATE TABLE IF NOT EXISTS mail_meta (
  message_id        TEXT PRIMARY KEY,
  to_username       TEXT NOT NULL,
  thread_id         TEXT,
  in_reply_to       TEXT,
  references_header TEXT,
  reply_to          TEXT,
  auth_status       TEXT,
  trashed_at        TEXT,
  updated_at        TEXT,
  is_spam           INTEGER NOT NULL DEFAULT 0 CHECK (is_spam IN (0, 1)),
  labels_json       TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_mail_meta_thread
  ON mail_meta (to_username, thread_id);
CREATE INDEX IF NOT EXISTS idx_mail_meta_spam
  ON mail_meta (to_username, is_spam, message_id);
CREATE TABLE IF NOT EXISTS mail_daily_sends (
  username TEXT NOT NULL,
  day_key  TEXT NOT NULL,
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (username, day_key)
);
CREATE TABLE IF NOT EXISTS mail_user_prefs (
  username              TEXT PRIMARY KEY,
  signature             TEXT NOT NULL DEFAULT '',
  block_external_images INTEGER NOT NULL DEFAULT 1,
  split_view            TEXT NOT NULL DEFAULT 'none',
  blocked_senders       TEXT NOT NULL DEFAULT '[]',
  undo_send_seconds     INTEGER NOT NULL DEFAULT 5,
  updated_at            TEXT NOT NULL
);
