/**
 * Phase 1 — local accounts, profile, placement test, learning path and home data.
 * Several people can have their own account on the same computer; each sees only their own data.
 * Passwords: scrypt (Node built-in) with a random salt. "Remember me": a random token whose SHA-256 is stored.
 */
import crypto from 'node:crypto';
import type { DB } from './db';
import { AppError } from './store';
import { SECTIONS, QUESTIONS, publicQuestions, grade, type Level } from './data/placement';
import { STAGES, LEVEL_TO_STAGE, LEVEL_INFO, totalLessons, currentLevel } from './data/curriculum';
import {
  GOALS, SELF_LEVELS, type HomeData, type LearningPath, type PlacementBank, type PlacementDraft, type PlacementResult,
  type PlanItem, type Profile, type Session, type User,
} from '../shared/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(expected, got);
}
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Local date (the learner's computer clock) as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The 60-minute daily structure (phase 2 builds the lessons), scaled to the learner's daily time. */
const PLAN_BASE: { key: PlanItem['key']; minutes: number; phase: number }[] = [
  { key: 'listening', minutes: 10, phase: 2 }, { key: 'vocabulary', minutes: 10, phase: 2 }, { key: 'video', minutes: 10, phase: 2 },
  { key: 'conversation', minutes: 20, phase: 2 }, { key: 'review', minutes: 5, phase: 2 }, { key: 'quiz', minutes: 5, phase: 2 },
];
export const BUILT_PHASE = 7;

export function dailyPlan(dailyMinutes: number): { totalMinutes: number; items: PlanItem[] } {
  const scale = dailyMinutes / 60;
  const items = PLAN_BASE.map((b) => ({ key: b.key, minutes: Math.max(5, Math.round((b.minutes * scale) / 5) * 5), phase: b.phase, available: b.phase <= BUILT_PHASE }));
  return { totalMinutes: items.reduce((n, i) => n + i.minutes, 0), items };
}

type Row = Record<string, unknown>;

export function createAccounts(db: DB, opts: { now?: () => Date } = {}) {
  const now = opts.now ?? (() => new Date());
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)'),
    insertProfile: db.prepare('INSERT INTO profiles (user_id) VALUES (?)'),
    profile: db.prepare('SELECT * FROM profiles WHERE user_id = ?'),
    session: db.prepare('SELECT user_id FROM sessions WHERE token_hash = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id) VALUES (?, ?)'),
    touchSession: db.prepare("UPDATE sessions SET last_used = datetime('now') WHERE token_hash = ?"),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    delUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    path: db.prepare('SELECT * FROM learning_paths WHERE user_id = ?'),
    latestResult: db.prepare('SELECT * FROM placement_results WHERE user_id = ? ORDER BY id DESC LIMIT 1'),
    draft: db.prepare('SELECT answers, idx FROM placement_drafts WHERE user_id = ?'),
    saveDraft: db.prepare(`INSERT INTO placement_drafts (user_id, answers, idx) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET answers = excluded.answers, idx = excluded.idx, updated_at = datetime('now')`),
    delDraft: db.prepare('DELETE FROM placement_drafts WHERE user_id = ?'),
    studyDates: db.prepare('SELECT study_date FROM study_days WHERE user_id = ? ORDER BY study_date DESC'),
    stageDone: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ? AND stage_index = ?'),
    wordCount: db.prepare('SELECT COUNT(*) AS n FROM learned_words WHERE user_id = ?'),
  };

  // ---------- brute-force protection (per email, in memory) ----------
  const fails = new Map<string, { n: number; until: number }>();
  const MAX_FAILS = 8;
  const LOCK_MS = 5 * 60_000;

  const userDto = (u: Row): User => ({ id: Number(u.id), email: String(u.email), name: String(u.name), createdAt: String(u.created_at) });
  const profileDto = (p: Row): Profile => ({
    goal: p.goal as Profile['goal'], dailyMinutes: Number(p.daily_minutes), field: String(p.field), selfLevel: p.self_level as Profile['selfLevel'],
  });
  function session(userId: number): Session {
    const u = q.userById.get(userId) as Row | undefined;
    if (!u) throw new AppError('unauthorized');
    return { user: userDto(u), profile: profileDto(q.profile.get(userId) as Row), hasPlacement: Boolean(q.path.get(userId)) };
  }

  function validateCredentials(email: unknown, password: unknown) {
    const e = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(e) || e.length > 120) throw new AppError('invalid_email');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new AppError('weak_password');
    return { email: e, password };
  }

  /** Returns the session and (when remember=true) a token to keep on this computer. */
  function register(input: unknown): { session: Session; userId: number } {
    const i = (input ?? {}) as Record<string, unknown>;
    const name = typeof i.name === 'string' ? i.name.trim() : '';
    if (name.length < 2 || name.length > 60) throw new AppError('invalid_name');
    const { email, password } = validateCredentials(i.email, i.password);
    if (q.userByEmail.get(email)) throw new AppError('email_taken');
    const hash = hashPassword(password);
    db.exec('BEGIN');
    try {
      const { lastInsertRowid } = q.insertUser.run(email, name, hash);
      q.insertProfile.run(Number(lastInsertRowid));
      db.exec('COMMIT');
      return { session: session(Number(lastInsertRowid)), userId: Number(lastInsertRowid) };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function login(input: unknown): { session: Session; userId: number } {
    const i = (input ?? {}) as Record<string, unknown>;
    const email = typeof i.email === 'string' ? i.email.trim().toLowerCase() : '';
    const f = fails.get(email);
    if (f && f.n >= MAX_FAILS && f.until > Date.now()) throw new AppError('too_many_attempts');
    const u = q.userByEmail.get(email) as Row | undefined;
    if (!u || typeof i.password !== 'string' || i.password.length > 128 || !verifyPassword(i.password, String(u.password_hash))) {
      const cur = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + LOCK_MS };
      cur.n += 1; cur.until = Date.now() + LOCK_MS;
      fails.set(email, cur);
      throw new AppError('invalid_credentials');
    }
    fails.delete(email);
    return { session: session(Number(u.id)), userId: Number(u.id) };
  }

  function createRememberToken(userId: number): string {
    const token = crypto.randomBytes(32).toString('hex');
    q.insertSession.run(sha256(token), userId);
    return token;
  }
  function resumeFromToken(token: string | null): number | null {
    if (!token) return null;
    const r = q.session.get(sha256(token)) as { user_id: number } | undefined;
    if (!r) return null;
    q.touchSession.run(sha256(token));
    return Number(r.user_id);
  }
  function forgetToken(token: string | null) { if (token) q.delSession.run(sha256(token)); }

  function changePassword(userId: number, current: unknown, next: unknown) {
    const u = q.userById.get(userId) as Row;
    if (typeof current !== 'string' || !verifyPassword(current, String(u.password_hash))) throw new AppError('wrong_password');
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) throw new AppError('weak_password');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), userId);
    q.delUserSessions.run(userId); // every remembered login must sign in again
  }

  function deleteAccount(userId: number, password: unknown) {
    const u = q.userById.get(userId) as Row;
    if (typeof password !== 'string' || !verifyPassword(password, String(u.password_hash))) throw new AppError('wrong_password');
    db.prepare('DELETE FROM users WHERE id = ?').run(userId); // ON DELETE CASCADE removes all of the user's data
  }

  function updateProfile(userId: number, patch: unknown): Session {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new AppError('invalid_profile');
    const p = patch as Record<string, unknown>;
    const cur = profileDto(q.profile.get(userId) as Row);
    const next = { ...cur };
    for (const [k, v] of Object.entries(p)) {
      switch (k) {
        case 'name': {
          const n = typeof v === 'string' ? v.trim() : '';
          if (n.length < 2 || n.length > 60) throw new AppError('invalid_name');
          db.prepare('UPDATE users SET name = ? WHERE id = ?').run(n, userId);
          break;
        }
        case 'goal': if (!GOALS.includes(v as Profile['goal'])) throw new AppError('invalid_profile'); next.goal = v as Profile['goal']; break;
        case 'dailyMinutes': if (!Number.isInteger(v) || (v as number) < 10 || (v as number) > 240) throw new AppError('invalid_minutes'); next.dailyMinutes = v as number; break;
        case 'field': if (typeof v !== 'string' || v.length > 80) throw new AppError('invalid_profile'); next.field = v.trim(); break;
        case 'selfLevel': if (!SELF_LEVELS.includes(v as Profile['selfLevel'])) throw new AppError('invalid_profile'); next.selfLevel = v as Profile['selfLevel']; break;
        default: throw new AppError('invalid_profile');
      }
    }
    db.prepare("UPDATE profiles SET goal = ?, daily_minutes = ?, field = ?, self_level = ?, updated_at = datetime('now') WHERE user_id = ?")
      .run(next.goal, next.dailyMinutes, next.field, next.selfLevel, userId);
    return session(userId);
  }

  // ---------- placement ----------
  function resultDto(r: Row | undefined): PlacementResult | null {
    if (!r) return null;
    const level = r.level as Level;
    return { level, levelInfo: LEVEL_INFO[level], score: Number(r.score), maxScore: Number(r.max_score), sections: JSON.parse(String(r.section_scores)), createdAt: String(r.created_at) };
  }

  function pathDto(userId: number): LearningPath | null {
    const p = q.path.get(userId) as Row | undefined;
    if (!p) return null;
    const idx = Number(p.current_stage_index);
    const start = Number(p.start_stage_index);
    const stage = STAGES[idx];
    const doneInStage = Math.min(STAGES[idx].lessons, Number((q.stageDone.get(userId, idx) as { n: number }).n));
    const before = STAGES.slice(0, idx).reduce((n, s) => n + s.lessons, 0);
    const level = currentLevel(p.level as Level, idx);
    return {
      level, levelInfo: LEVEL_INFO[level], currentStageIndex: idx,
      progressPercent: Math.min(100, Math.round(((before + doneInStage) / totalLessons()) * 1000) / 10),
      stageProgress: { done: doneInStage, total: stage.lessons },
      stages: STAGES.map((s, i) => ({
        id: s.id, cefr: s.cefr, title: s.title, description: s.description, skills: s.skills, lessons: s.lessons,
        status: i < start ? 'skipped' : i < idx ? 'done' : i === idx ? 'current' : 'locked',
      })),
    };
  }

  const bank = (): PlacementBank => ({ sections: SECTIONS, questions: publicQuestions() });

  function getDraft(userId: number): PlacementDraft | null {
    const r = q.draft.get(userId) as { answers: string; idx: number } | undefined;
    return r ? { answers: JSON.parse(r.answers), idx: Number(r.idx), total: QUESTIONS.length } : null;
  }
  function saveDraft(userId: number, d: unknown) {
    const o = (d ?? {}) as Record<string, unknown>;
    const ids = new Set(QUESTIONS.map((x) => x.id));
    const answers: Record<string, number> = {};
    if (!o.answers || typeof o.answers !== 'object') throw new AppError('invalid_answers');
    for (const [k, v] of Object.entries(o.answers as Record<string, unknown>)) {
      if (!ids.has(k) || !Number.isInteger(v) || (v as number) < -1 || (v as number) > 3) throw new AppError('invalid_answers');
      answers[k] = v as number;
    }
    const idx = Number.isInteger(o.idx) ? Math.max(0, Math.min(QUESTIONS.length - 1, o.idx as number)) : 0;
    q.saveDraft.run(userId, JSON.stringify(answers), idx);
  }

  function submitPlacement(userId: number, raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError('invalid_answers');
    const answers: Record<string, number | null> = {};
    for (const qq of QUESTIONS) {
      const v = (raw as Record<string, unknown>)[qq.id];
      answers[qq.id] = Number.isInteger(v) && (v as number) >= 0 && (v as number) < qq.options.length ? (v as number) : null;
    }
    const g = grade(answers);
    const startStage = LEVEL_TO_STAGE[g.level];
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO placement_results (user_id, level, score, max_score, section_scores, answers) VALUES (?, ?, ?, ?, ?, ?)')
        .run(userId, g.level, g.score, g.maxScore, JSON.stringify(g.sections), JSON.stringify(answers));
      // a retake rebuilds the path from the new level
      db.prepare(`INSERT INTO learning_paths (user_id, level, start_stage_index, current_stage_index) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET level = excluded.level, start_stage_index = excluded.start_stage_index,
          current_stage_index = excluded.current_stage_index, created_at = datetime('now')`).run(userId, g.level, startStage, startStage);
      q.delDraft.run(userId);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { result: resultDto(q.latestResult.get(userId) as Row)!, path: pathDto(userId)! };
  }

  const placementResult = (userId: number) => ({ result: resultDto(q.latestResult.get(userId) as Row | undefined), path: pathDto(userId) });

  // ---------- home ----------
  function streakInfo(userId: number, today: string) {
    const dates = (q.studyDates.all(userId) as { study_date: string }[]).map((r) => r.study_date);
    const set = new Set(dates);
    let cursor = set.has(today) ? today : addDays(today, -1);
    let streak = 0;
    while (set.has(cursor)) { streak++; cursor = addDays(cursor, -1); }
    return { streak, totalDays: dates.length, studiedToday: set.has(today) };
  }

  /** Bookkeeping when a daily lesson is completed: lesson count in the current stage, study day, learned words. */
  function recordLesson(userId: number, dayNo: number, today: string, minutes: number, words: string[]) {
    const p = q.path.get(userId) as Row;
    const idx = Number(p.current_stage_index);
    const n = Number((q.stageDone.get(userId, idx) as { n: number }).n);
    db.prepare('INSERT INTO lesson_completions (user_id, stage_index, lesson_no, day_no, study_date, minutes) VALUES (?, ?, ?, ?, ?, ?)').run(userId, idx, n + 1, dayNo, today, minutes);
    db.prepare(`INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes`).run(userId, today, minutes);
    const ins = db.prepare('INSERT OR IGNORE INTO learned_words (user_id, word) VALUES (?, ?)');
    for (const w of words) ins.run(userId, w.toLowerCase());
  }

  function home(userId: number, daily: HomeData['daily'] = null, videos: HomeData['videos'] = null, words: HomeData['words'] = null, tutor: HomeData['tutor'] = null, exams: HomeData['exams'] = null, coach: HomeData['coach'] = null, career: HomeData['career'] = null): HomeData {
    const s = session(userId);
    const today = localDate(now());
    const path = pathDto(userId);
    return {
      user: s.user, profile: s.profile, placement: resultDto(q.latestResult.get(userId) as Row | undefined), path, daily, videos, words, tutor, exams, coach, career,
      stats: { wordsLearned: words ? words.learned : Number((q.wordCount.get(userId) as { n: number }).n), ...streakInfo(userId, today) },
      plan: path ? dailyPlan(s.profile.dailyMinutes) : null,
      today,
    };
  }

  return {
    register, login, session, createRememberToken, resumeFromToken, forgetToken, changePassword, deleteAccount, updateProfile,
    bank, getDraft, saveDraft, submitPlacement, placementResult, home, recordLesson, hasPath: (id: number) => Boolean(q.path.get(id)),
  };
}

export type Accounts = ReturnType<typeof createAccounts>;
