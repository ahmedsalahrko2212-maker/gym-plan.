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

-- Phase 3: vocabulary notebook with spaced repetition
CREATE TABLE IF NOT EXISTS user_words (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_id       TEXT NOT NULL,
  source        TEXT NOT NULL DEFAULT 'set',   -- set | lesson
  added_date    TEXT NOT NULL,
  reps          INTEGER NOT NULL DEFAULT 0,
  interval_days INTEGER NOT NULL DEFAULT 0,
  ease          REAL NOT NULL DEFAULT 2.5,
  lapses        INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  wrong_count   INTEGER NOT NULL DEFAULT 0,
  last_result   INTEGER,                       -- 1 correct, 0 wrong
  last_reviewed TEXT,
  due_date      TEXT NOT NULL,
  favorite      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, word_id)
);
CREATE INDEX IF NOT EXISTS idx_user_words_due ON user_words (user_id, due_date);

CREATE TABLE IF NOT EXISTS word_sets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  set_no         INTEGER NOT NULL,
  created_date   TEXT NOT NULL,
  word_ids       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'learning',  -- learning | completed
  completed_date TEXT,
  quiz_result    TEXT,
  UNIQUE (user_id, set_no)
);

CREATE TABLE IF NOT EXISTS review_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_id    TEXT NOT NULL,
  study_date TEXT NOT NULL,
  correct    INTEGER NOT NULL,
  kind       TEXT NOT NULL,          -- set_quiz | review | lesson_review
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Phase 4: video listening progress
CREATE TABLE IF NOT EXISTS video_progress (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id     TEXT NOT NULL,
  watched      INTEGER NOT NULL DEFAULT 0,
  watched_date TEXT,
  attempts     INTEGER NOT NULL DEFAULT 0,
  last_score   INTEGER,
  best_score   INTEGER,
  quiz_total   INTEGER,
  quiz_date    TEXT,
  PRIMARY KEY (user_id, video_id)
);

-- Phase 5: AI voice tutor
CREATE TABLE IF NOT EXISTS tutor_sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active',   -- active | ended
  study_date  TEXT NOT NULL,
  started_at  INTEGER NOT NULL,
  ended_at    INTEGER,
  last_beat   INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  level       TEXT NOT NULL,
  model       TEXT,
  usage       TEXT,
  report      TEXT
);
CREATE INDEX IF NOT EXISTS idx_tutor_sessions_user ON tutor_sessions (user_id, study_date);

CREATE TABLE IF NOT EXISTS tutor_turns (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  INTEGER NOT NULL REFERENCES tutor_sessions(id) ON DELETE CASCADE,
  idx         INTEGER NOT NULL,
  role        TEXT NOT NULL,               -- tutor | learner
  text_en     TEXT NOT NULL,
  text_ar     TEXT NOT NULL DEFAULT '',
  help_ar     TEXT NOT NULL DEFAULT '',
  correction  TEXT,                        -- JSON
  pron        TEXT,                        -- JSON pronunciation scores
  new_words   TEXT,                        -- JSON
  api_user    TEXT,                        -- exact text sent to the model for a learner turn
  api_content TEXT,                        -- full model content blocks for a tutor turn (replayed unchanged)
  flags       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, idx)
);

-- Phase 6: exams
CREATE TABLE IF NOT EXISTS exams (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type           TEXT NOT NULL,                 -- weekly | monthly
  status         TEXT NOT NULL DEFAULT 'in_progress',
  created_date   TEXT NOT NULL,
  completed_date TEXT,
  stage_index    INTEGER NOT NULL,
  items          TEXT NOT NULL,                 -- JSON, with answers (server only)
  answers        TEXT NOT NULL DEFAULT '{}',
  overall        INTEGER,
  passed         INTEGER,
  report         TEXT,
  retake_of      INTEGER REFERENCES exams(id)
);
CREATE INDEX IF NOT EXISTS idx_exams_user ON exams (user_id, type);

CREATE TABLE IF NOT EXISTS exam_reviews (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id        INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  skill          TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending | done
  items          TEXT NOT NULL,
  answers        TEXT NOT NULL DEFAULT '{}',
  score          INTEGER,
  created_date   TEXT NOT NULL,
  completed_date TEXT
);

-- Phase 7: professional English + adaptive coach
CREATE TABLE IF NOT EXISTS career_progress (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type   TEXT NOT NULL,                  -- unit | track
  item_id     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  last_score  INTEGER,
  best_score  INTEGER,
  total       INTEGER,
  completed   INTEGER NOT NULL DEFAULT 0,
  last_date   TEXT,
  PRIMARY KEY (user_id, item_type, item_id)
);

CREATE TABLE IF NOT EXISTS career_writing (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id      TEXT NOT NULL,
  text         TEXT NOT NULL,
  checks       TEXT NOT NULL,                 -- JSON: rule-based checks
  ai           TEXT,                          -- JSON: AI feedback (when configured)
  score        INTEGER NOT NULL,
  created_date TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_career_writing_user ON career_writing (user_id, task_id);

CREATE TABLE IF NOT EXISTS coach_state (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  difficulty   INTEGER NOT NULL,              -- 0 beginner .. 3 advanced
  changed_date TEXT NOT NULL,
  history      TEXT NOT NULL DEFAULT '[]'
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
  migrate(db);
  return db;
}

/** Add columns introduced after a database was first created. */
function migrate(db) {
  const cols = db.prepare('PRAGMA table_info(profiles)').all().map((c) => c.name);
  if (!cols.includes('words_per_day')) db.exec('ALTER TABLE profiles ADD COLUMN words_per_day INTEGER NOT NULL DEFAULT 6');
  const ucols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!ucols.includes('token_version')) db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('career_track')) db.exec("ALTER TABLE profiles ADD COLUMN career_track TEXT NOT NULL DEFAULT 'general'");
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
