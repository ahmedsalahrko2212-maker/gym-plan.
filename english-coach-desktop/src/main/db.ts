/**
 * Local database: SQLite built into Electron's Node.js (node:sqlite) — no native modules to compile.
 * The file lives in the user's app-data folder (Windows: %APPDATA%\English Coach\english-coach.db).
 * Versioned migrations: each phase adds its tables without touching existing data.
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DB = DatabaseSync;

/** Ordered migrations. Never edit an applied one — append a new one. */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'app shell: settings + secrets',
    sql: `
      CREATE TABLE settings (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      -- API keys encrypted with the OS (DPAPI / Keychain) via Electron safeStorage; stored as base64 ciphertext
      CREATE TABLE secrets (
        name       TEXT PRIMARY KEY,
        cipher     TEXT NOT NULL,
        hint       TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );`,
  },
  {
    version: 2,
    name: 'phase 1: accounts, profiles, placement test, learning path',
    sql: `
      CREATE TABLE users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name          TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      -- "remember me" sessions on this computer (only a SHA-256 of the token is stored)
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_used  TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE profiles (
        user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        goal          TEXT NOT NULL DEFAULT 'fluent_speaking',
        daily_minutes INTEGER NOT NULL DEFAULT 60,
        field         TEXT NOT NULL DEFAULT '',
        self_level    TEXT NOT NULL DEFAULT 'absolute_beginner',
        updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE placement_results (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        level          TEXT NOT NULL,
        score          INTEGER NOT NULL,
        max_score      INTEGER NOT NULL,
        section_scores TEXT NOT NULL,
        answers        TEXT NOT NULL,
        created_at     TEXT NOT NULL DEFAULT (datetime('now'))
      );
      -- unfinished placement test, saved after every answer
      CREATE TABLE placement_drafts (
        user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        answers    TEXT NOT NULL,
        idx        INTEGER NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE learning_paths (
        user_id             INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        level               TEXT NOT NULL,
        start_stage_index   INTEGER NOT NULL,
        current_stage_index INTEGER NOT NULL,
        created_at          TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE study_days (
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        study_date TEXT NOT NULL,
        minutes    INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, study_date)
      );`,
  },
  {
    version: 3,
    name: 'phase 2: daily 60-minute lessons',
    sql: `
      CREATE TABLE daily_sessions (
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_no       INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'in_progress',   -- in_progress | completed
        started_at   INTEGER NOT NULL,
        completed_at INTEGER,
        study_date   TEXT,
        PRIMARY KEY (user_id, day_no)
      );
      CREATE TABLE daily_activities (
        user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_no        INTEGER NOT NULL,
        activity_key  TEXT NOT NULL,
        elapsed_ms    INTEGER NOT NULL DEFAULT 0,
        running_since INTEGER,          -- ms epoch while the timer runs
        last_beat     INTEGER,          -- last heartbeat from the open window
        task_done     INTEGER NOT NULL DEFAULT 0,
        result        TEXT,
        PRIMARY KEY (user_id, day_no, activity_key)
      );
      -- in-activity progress (answers chosen, cards opened, conversation turn…), saved as you go
      CREATE TABLE daily_drafts (
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_no       INTEGER NOT NULL,
        activity_key TEXT NOT NULL,
        data         TEXT NOT NULL,
        updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, day_no, activity_key)
      );
      CREATE TABLE lesson_completions (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        stage_index INTEGER NOT NULL,
        lesson_no   INTEGER NOT NULL,
        day_no      INTEGER NOT NULL,
        study_date  TEXT NOT NULL,
        minutes     INTEGER NOT NULL,
        created_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE learned_words (
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        word       TEXT NOT NULL,
        learned_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, word)
      );`,
  },
  {
    version: 4,
    name: 'phase 3: vocabulary notebook + spaced repetition',
    sql: `
      ALTER TABLE profiles ADD COLUMN words_per_day INTEGER NOT NULL DEFAULT 6;
      CREATE TABLE user_words (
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
        last_result   INTEGER,
        last_reviewed TEXT,
        due_date      TEXT NOT NULL,
        favorite      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, word_id)
      );
      CREATE INDEX idx_user_words_due ON user_words (user_id, due_date);
      CREATE TABLE word_sets (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        set_no         INTEGER NOT NULL,
        created_date   TEXT NOT NULL,
        word_ids       TEXT NOT NULL,
        status         TEXT NOT NULL DEFAULT 'learning',
        completed_date TEXT,
        quiz_result    TEXT,
        UNIQUE (user_id, set_no)
      );
      CREATE TABLE review_log (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        word_id    TEXT NOT NULL,
        study_date TEXT NOT NULL,
        correct    INTEGER NOT NULL,
        kind       TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      -- small per-user drafts for flows outside the daily lesson (e.g. today's word set: position, quiz answers)
      CREATE TABLE user_drafts (
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key        TEXT NOT NULL,
        data       TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, key)
      );`,
  },
  {
    version: 5,
    name: 'phase 4: video listening progress',
    sql: `
      CREATE TABLE video_progress (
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
      );`,
  },
  {
    version: 6,
    name: 'phase 5: AI voice tutor',
    sql: `
      CREATE TABLE tutor_sessions (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scenario    TEXT NOT NULL,
        status      TEXT NOT NULL DEFAULT 'active',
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
      CREATE INDEX idx_tutor_sessions_user ON tutor_sessions (user_id, study_date);
      CREATE TABLE tutor_turns (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  INTEGER NOT NULL REFERENCES tutor_sessions(id) ON DELETE CASCADE,
        idx         INTEGER NOT NULL,
        role        TEXT NOT NULL,
        text_en     TEXT NOT NULL,
        text_ar     TEXT NOT NULL DEFAULT '',
        help_ar     TEXT NOT NULL DEFAULT '',
        correction  TEXT,
        pron        TEXT,
        new_words   TEXT,
        api_user    TEXT,       -- exact text sent to the model for a learner turn
        api_content TEXT,       -- full model content blocks for a tutor turn (replayed unchanged)
        flags       TEXT,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (session_id, idx)
      );`,
  },
  {
    version: 7,
    name: 'phase 6: exams + personalised reviews',
    sql: `
      CREATE TABLE exams (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type           TEXT NOT NULL,                 -- weekly | monthly
        status         TEXT NOT NULL DEFAULT 'in_progress',
        created_date   TEXT NOT NULL,
        completed_date TEXT,
        stage_index    INTEGER NOT NULL,
        items          TEXT NOT NULL,                 -- JSON incl. answers (never sent to the UI before submitting)
        answers        TEXT NOT NULL DEFAULT '{}',
        overall        INTEGER,
        passed         INTEGER,
        report         TEXT,
        retake_of      INTEGER REFERENCES exams(id)
      );
      CREATE INDEX idx_exams_user ON exams (user_id, type);
      CREATE TABLE exam_reviews (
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
      );`,
  },
  {
    version: 8,
    name: 'phase 7: professional English + smart coach',
    sql: `
      ALTER TABLE profiles ADD COLUMN career_track TEXT NOT NULL DEFAULT 'general';
      CREATE TABLE career_progress (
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
      CREATE TABLE career_writing (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        task_id      TEXT NOT NULL,
        text         TEXT NOT NULL,
        checks       TEXT NOT NULL,                 -- JSON: rule-based checks
        ai           TEXT,                          -- JSON: Claude feedback (when a key is set)
        score        INTEGER NOT NULL,
        created_date TEXT NOT NULL
      );
      CREATE INDEX idx_career_writing_user ON career_writing (user_id, task_id);
      CREATE TABLE coach_state (
        user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        difficulty   INTEGER NOT NULL,              -- 0 beginner .. 3 advanced
        changed_date TEXT NOT NULL,
        history      TEXT NOT NULL DEFAULT '[]'
      );`,
  },
];

export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  migrate(db);
  return db;
}

export function schemaVersion(db: DB): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

export function migrate(db: DB): number {
  let current = schemaVersion(db);
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec('COMMIT');
      current = m.version;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return current;
}
