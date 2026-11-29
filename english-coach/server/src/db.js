import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const VAR_DIR = path.resolve(__dirname, '..', 'var');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  native_language  TEXT NOT NULL DEFAULT 'ar',
  goal             TEXT NOT NULL DEFAULT 'fluent_speaking',
  daily_minutes    INTEGER NOT NULL DEFAULT 60,
  field            TEXT NOT NULL DEFAULT '',
  ui_language      TEXT NOT NULL DEFAULT 'ar',
  self_level       TEXT NOT NULL DEFAULT 'absolute_beginner',
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS placement_results (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level          TEXT NOT NULL,
  score          INTEGER NOT NULL,
  max_score      INTEGER NOT NULL,
  section_scores TEXT NOT NULL,
  answers        TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS learning_paths (
  user_id             INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level               TEXT NOT NULL,
  start_stage_index   INTEGER NOT NULL,
  current_stage_index INTEGER NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lesson_completions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage_index  INTEGER NOT NULL,
  lesson_no    INTEGER NOT NULL,
  study_date   TEXT NOT NULL,
  minutes      INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, stage_index, lesson_no)
);

CREATE TABLE IF NOT EXISTS study_days (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  study_date TEXT NOT NULL,
  minutes    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, study_date)
);

-- Phase 2: daily 60-minute lessons
CREATE TABLE IF NOT EXISTS daily_sessions (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_no       INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'in_progress',  -- in_progress | completed
  started_at   INTEGER NOT NULL,                     -- ms epoch
  completed_at INTEGER,
  study_date   TEXT,                                 -- learner's local date when completed
  PRIMARY KEY (user_id, day_no)
);

CREATE TABLE IF NOT EXISTS daily_activities (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_no        INTEGER NOT NULL,
  activity_key  TEXT NOT NULL,
  elapsed_ms    INTEGER NOT NULL DEFAULT 0,
  running_since INTEGER,          -- ms epoch while the timer runs, NULL when paused
  last_beat     INTEGER,          -- last heartbeat from the open app
  task_done     INTEGER NOT NULL DEFAULT 0,
  result        TEXT,
  PRIMARY KEY (user_id, day_no, activity_key)
);

CREATE TABLE IF NOT EXISTS learned_words (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word       TEXT NOT NULL,
  learned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, word)
);
`;

export function openDb(file = process.env.DB_PATH || path.join(VAR_DIR, 'app.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

/** Run fn inside a transaction. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
