import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { tx } from './db.js';
import { SECTIONS, publicQuestions, grade, QUESTIONS } from './data/placement.js';
import { STAGES, LEVEL_TO_STAGE, LEVEL_INFO, totalLessons } from './data/curriculum.js';
import { registerDaily } from './daily.js';
import { registerVocab } from './vocab.js';
import { registerVideos } from './videos.js';
import { registerTutor } from './tutor/routes.js';
import { createTutorAI } from './tutor/ai.js';
import { createSpeech } from './tutor/speech.js';
import { registerExams } from './exams/routes.js';
import { registerCareer } from './career.js';
import { registerCoach, DIFFICULTY, DIFF_TO_TUTOR_LEVEL } from './coach.js';

const COOKIE = 'ec_token';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GOALS = ['fluent_speaking', 'work', 'travel', 'study', 'exams'];
const SELF_LEVELS = ['absolute_beginner', 'beginner', 'intermediate', 'advanced'];

export class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const bad = (code) => new HttpError(400, code);

/** Client sends its local date so streaks follow the learner's timezone. */
function localDate(value) {
  if (typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value))) return value;
  return new Date().toISOString().slice(0, 10);
}
function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Small in-memory limiter for login/register (per IP + per email): blocks password guessing. */
export function createLimiter({ max, windowMs, clock = Date.now }) {
  const hits = new Map();
  return {
    blocked(key) { const h = hits.get(key); return Boolean(h && h.until > clock() && h.n >= max); },
    fail(key) {
      const now = clock();
      const h = hits.get(key);
      if (!h || h.until <= now) hits.set(key, { n: 1, until: now + windowMs }); else h.n += 1;
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
    },
    reset(key) { hits.delete(key); },
  };
}

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://upload.wikimedia.org", "media-src 'self' blob: https://upload.wikimedia.org", "connect-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export function createApp({ db, secret, clientDist, secureCookies = false, clock = Date.now, timeScale = 1, graceMs = 30_000, ai = createTutorAI(), speech = createSpeech(), examsAlwaysOpen = false, trustProxy = false }) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1); // behind Render/Railway/nginx: real client IP + https detection

  // ---------- security headers ----------
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin',
      'Content-Security-Policy': CSP,
    });
    if (secureCookies) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  // ---------- CSRF defence: state-changing API calls must come from this site (plus SameSite=Lax cookies) ----------
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next(); // same-origin fetches from older browsers / server-to-server tests
    let host = '';
    try { host = new URL(origin).host; } catch { /* invalid */ }
    const expected = (trustProxy && req.get('x-forwarded-host')) || req.get('host');
    return host && host === expected ? next() : next(new HttpError(403, 'bad_origin'));
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // ---------- helpers ----------
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT id, email, name, created_at FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)'),
    insertProfile: db.prepare('INSERT INTO profiles (user_id, ui_language) VALUES (?, ?)'),
    profile: db.prepare('SELECT * FROM profiles WHERE user_id = ?'),
    latestResult: db.prepare('SELECT * FROM placement_results WHERE user_id = ? ORDER BY id DESC LIMIT 1'),
    path: db.prepare('SELECT * FROM learning_paths WHERE user_id = ?'),
    learnedSet: db.prepare('SELECT word FROM learned_words WHERE user_id = ?'),
    studyDates: db.prepare('SELECT study_date FROM study_days WHERE user_id = ? ORDER BY study_date DESC'),
    stageCompletions: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ? AND stage_index = ?'),
    totalCompletions: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ?'),
  };

  const tokenVersion = db.prepare('SELECT token_version FROM users WHERE id = ?');
  function issue(res, userId) {
    // v = token version: changing the password (or deleting the account) logs out every other device
    const token = jwt.sign({ sub: userId, v: tokenVersion.get(userId).token_version }, secret, { expiresIn: '30d', algorithm: 'HS256' });
    res.cookie(COOKIE, token, {
      httpOnly: true, sameSite: 'lax', secure: secureCookies, maxAge: 30 * 24 * 3600 * 1000, path: '/',
    });
  }

  function auth(req, _res, next) {
    try {
      const payload = jwt.verify(req.cookies?.[COOKIE] || '', secret, { algorithms: ['HS256'] });
      const user = q.userById.get(payload.sub);
      if (!user || (payload.v ?? 0) !== tokenVersion.get(user.id).token_version) throw new Error('gone');
      req.user = user;
      next();
    } catch {
      next(new HttpError(401, 'unauthorized'));
    }
  }

  function profileDto(p) {
    return {
      nativeLanguage: p.native_language, goal: p.goal, dailyMinutes: p.daily_minutes,
      field: p.field, uiLanguage: p.ui_language, selfLevel: p.self_level,
    };
  }

  function resultDto(r) {
    if (!r) return null;
    return {
      level: r.level, levelInfo: LEVEL_INFO[r.level], score: r.score, maxScore: r.max_score,
      sections: JSON.parse(r.section_scores), createdAt: r.created_at,
    };
  }

  function streakInfo(userId, today) {
    const dates = q.studyDates.all(userId).map((r) => r.study_date);
    const set = new Set(dates);
    let cursor = set.has(today) ? today : addDays(today, -1);
    let streak = 0;
    while (set.has(cursor)) { streak++; cursor = addDays(cursor, -1); }
    return { streak, totalDays: dates.length, studiedToday: set.has(today) };
  }

  function pathDto(userId) {
    const p = q.path.get(userId);
    if (!p) return null;
    const idx = p.current_stage_index;
    const stage = STAGES[idx];
    const doneInStage = q.stageCompletions.get(userId, idx).n;
    const before = STAGES.slice(0, idx).reduce((n, s) => n + s.lessons, 0);
    const progress = Math.min(100, Math.round(((before + doneInStage) / totalLessons()) * 1000) / 10);
    return {
      level: p.level,
      levelInfo: LEVEL_INFO[p.level],
      currentStageIndex: idx,
      progressPercent: progress,
      stageProgress: { done: doneInStage, total: stage.lessons },
      stages: STAGES.map((s, i) => ({
        id: s.id, cefr: s.cefr, title: s.title, description: s.description, skills: s.skills, lessons: s.lessons,
        status: i < p.start_stage_index ? 'skipped' : i < idx ? 'done' : i === idx ? 'current' : 'locked',
      })),
    };
  }

  /** Bookkeeping shared by every finished lesson: lesson count, study day, learned words, stage advance. */
  function recordLesson(userId, today, minutes, words) {
    const p = q.path.get(userId);
    const idx = p.current_stage_index;
    db.prepare('INSERT INTO lesson_completions (user_id, stage_index, lesson_no, study_date, minutes) VALUES (?, ?, ?, ?, ?)')
      .run(userId, idx, q.stageCompletions.get(userId, idx).n + 1, today, minutes);
    db.prepare(`INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes`).run(userId, today, minutes);
    const ins = db.prepare('INSERT OR IGNORE INTO learned_words (user_id, word) VALUES (?, ?)');
    for (const word of words) ins.run(userId, word);
    vocab.addLearned(userId, words, today);
    // Moving to the next stage happens only by passing the monthly exam (phase 6), never automatically.
  }

  // ---------- auth ----------
  const loginLimiter = createLimiter({ max: 8, windowMs: 15 * 60_000, clock });   // per IP + email
  const ipLimiter = createLimiter({ max: 40, windowMs: 15 * 60_000, clock });      // per IP (many people can share one IP)
  const registerLimiter = createLimiter({ max: 30, windowMs: 60 * 60_000, clock });
  app.post('/api/auth/register', (req, res) => {
    if (registerLimiter.blocked(req.ip)) throw new HttpError(429, 'too_many_attempts');
    registerLimiter.fail(req.ip);
    const { name, email, password, uiLanguage } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanName.length < 2 || cleanName.length > 60) throw bad('invalid_name');
    if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 120) throw bad('invalid_email');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw bad('weak_password');
    if (q.userByEmail.get(cleanEmail)) throw new HttpError(409, 'email_taken');
    const hash = bcrypt.hashSync(password, 10);
    const id = tx(db, () => {
      const { lastInsertRowid } = q.insertUser.run(cleanEmail, hash, cleanName);
      q.insertProfile.run(lastInsertRowid, uiLanguage === 'en' ? 'en' : 'ar');
      return Number(lastInsertRowid);
    });
    issue(res, id);
    res.status(201).json({ user: q.userById.get(id) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const key = `${req.ip}|${typeof email === 'string' ? email.trim().toLowerCase() : ''}`;
    if (loginLimiter.blocked(key) || ipLimiter.blocked(req.ip)) throw new HttpError(429, 'too_many_attempts');
    const user = typeof email === 'string' ? q.userByEmail.get(email.trim().toLowerCase()) : null;
    if (!user || typeof password !== 'string' || password.length > 128 || !bcrypt.compareSync(password, user.password_hash)) {
      loginLimiter.fail(key);
      ipLimiter.fail(req.ip);
      throw new HttpError(401, 'invalid_credentials');
    }
    loginLimiter.reset(key);
    issue(res, user.id);
    res.json({ user: q.userById.get(user.id) });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.post('/api/auth/password', auth, (req, res) => {
    const { current, next } = req.body || {};
    const row = q.userByEmail.get(req.user.email);
    if (typeof current !== 'string' || !bcrypt.compareSync(current, row.password_hash)) throw new HttpError(401, 'wrong_password');
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) throw bad('weak_password');
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(bcrypt.hashSync(next, 10), req.user.id);
    issue(res, req.user.id); // this device stays logged in; other devices must log in again
    res.json({ ok: true });
  });

  /** Delete the account and ALL its data (cascade). Requires the password. */
  app.post('/api/auth/delete-account', auth, (req, res) => {
    const row = q.userByEmail.get(req.user.email);
    if (typeof req.body?.password !== 'string' || !bcrypt.compareSync(req.body.password, row.password_hash)) throw new HttpError(401, 'wrong_password');
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', auth, (req, res) => {
    const prof = q.profile.get(req.user.id);
    res.json({ user: req.user, profile: profileDto(prof), hasPlacement: Boolean(q.path.get(req.user.id)) });
  });

  // ---------- profile ----------
  app.get('/api/profile', auth, (req, res) => {
    res.json({
      user: req.user,
      profile: profileDto(q.profile.get(req.user.id)),
      placement: resultDto(q.latestResult.get(req.user.id)),
    });
  });

  app.put('/api/profile', auth, (req, res) => {
    const b = req.body || {};
    const cur = q.profile.get(req.user.id);
    const next = { ...profileDto(cur) };
    if (b.name !== undefined) {
      const n = typeof b.name === 'string' ? b.name.trim() : '';
      if (n.length < 2 || n.length > 60) throw bad('invalid_name');
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(n, req.user.id);
    }
    if (b.goal !== undefined) { if (!GOALS.includes(b.goal)) throw bad('invalid_goal'); next.goal = b.goal; }
    if (b.dailyMinutes !== undefined) {
      const m = Number(b.dailyMinutes);
      if (!Number.isInteger(m) || m < 10 || m > 240) throw bad('invalid_minutes');
      next.dailyMinutes = m;
    }
    if (b.field !== undefined) {
      if (typeof b.field !== 'string' || b.field.length > 80) throw bad('invalid_field');
      next.field = b.field.trim();
    }
    if (b.uiLanguage !== undefined) { if (!['ar', 'en'].includes(b.uiLanguage)) throw bad('invalid_language'); next.uiLanguage = b.uiLanguage; }
    if (b.nativeLanguage !== undefined) {
      if (typeof b.nativeLanguage !== 'string' || b.nativeLanguage.length > 30) throw bad('invalid_language');
      next.nativeLanguage = b.nativeLanguage.trim() || 'ar';
    }
    if (b.selfLevel !== undefined) { if (!SELF_LEVELS.includes(b.selfLevel)) throw bad('invalid_level'); next.selfLevel = b.selfLevel; }
    db.prepare(`UPDATE profiles SET native_language=?, goal=?, daily_minutes=?, field=?, ui_language=?, self_level=?,
      updated_at=datetime('now') WHERE user_id=?`)
      .run(next.nativeLanguage, next.goal, next.dailyMinutes, next.field, next.uiLanguage, next.selfLevel, req.user.id);
    res.json({ user: q.userById.get(req.user.id), profile: profileDto(q.profile.get(req.user.id)) });
  });

  // ---------- placement ----------
  app.get('/api/placement/questions', auth, (_req, res) => {
    res.json({ sections: SECTIONS, questions: publicQuestions() });
  });

  app.post('/api/placement/submit', auth, (req, res) => {
    const raw = req.body?.answers;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('invalid_answers');
    const answers = {};
    for (const qq of QUESTIONS) {
      const v = raw[qq.id];
      answers[qq.id] = Number.isInteger(v) && v >= 0 && v < qq.options.length ? v : null;
    }
    const g = grade(answers);
    const startStage = LEVEL_TO_STAGE[g.level];
    tx(db, () => {
      db.prepare(`INSERT INTO placement_results (user_id, level, score, max_score, section_scores, answers)
        VALUES (?, ?, ?, ?, ?, ?)`).run(req.user.id, g.level, g.score, g.maxScore, JSON.stringify(g.sections), JSON.stringify(answers));
      // A retake rebuilds the path from the new level; lesson history and learned words are kept.
      db.prepare(`INSERT INTO learning_paths (user_id, level, start_stage_index, current_stage_index)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET level=excluded.level, start_stage_index=excluded.start_stage_index,
          current_stage_index=excluded.current_stage_index, created_at=datetime('now')`)
        .run(req.user.id, g.level, startStage, startStage);
    });
    res.status(201).json({ result: resultDto(q.latestResult.get(req.user.id)), path: pathDto(req.user.id) });
  });

  app.get('/api/placement/result', auth, (req, res) => {
    res.json({ result: resultDto(q.latestResult.get(req.user.id)), path: pathDto(req.user.id) });
  });

  // ---------- dashboard ----------
  app.get('/api/dashboard', auth, (req, res) => {
    const today = localDate(req.query.today);
    const path = pathDto(req.user.id);
    res.json({
      user: req.user,
      profile: profileDto(q.profile.get(req.user.id)),
      hasPlacement: Boolean(path),
      path,
      wordsLearned: vocab.count(req.user.id, today),
      words: path ? (({ dueToday, forgotten, mastered, todaySet }) => ({ dueToday, forgotten, mastered, todaySet }))(vocab.summary(req.user.id, today)) : null,
      lessonsCompleted: q.totalCompletions.get(req.user.id).n,
      daily: path ? daily.summary(req.user.id, today) : null,
      videos: videos.summary(req.user.id),
      tutor: tutor.summary(req.user.id, today),
      exams: exams.summary(req.user.id, today),
      career: career.summary(req.user.id, today),
      coach: path ? coach.plan(req.user.id, today) : null,
      ...streakInfo(req.user.id, today),
    });
  });

  // ---------- vocabulary + spaced repetition (phase 3) ----------
  const vocab = registerVocab(app, { db, auth, HttpError, tx, localDate, getWordsCap: (u, d) => coach.wordsCap(u, d) });

  // ---------- video listening (phase 4) ----------
  const videos = registerVideos(app, {
    db, auth, HttpError, localDate, addWordToNotebook: (u, w, d) => vocab.addWord(u, w, d),
    getLevel: (u, d) => { const x = coach.difficulty(u, d); return x == null ? null : DIFFICULTY[x]; },
  });

  // ---------- AI voice tutor (phase 5) ----------
  const tutor = registerTutor(app, {
    db, auth, HttpError, localDate, ai, speech, clock,
    // the conversation level follows the coach's difficulty, never below the placement level
    getLevel: (u, d) => { const x = coach.difficulty(u, d); return x == null ? null : DIFF_TO_TUTOR_LEVEL[x]; },
    addWordToNotebook: (u, w, d) => vocab.addWord(u, w, d),
    addStudyMinutes: (u, d, m) => db.prepare(`INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes`).run(u, d, m),
  });

  // ---------- exams (phase 6) ----------
  const exams = registerExams(app, { db, auth, HttpError, localDate, speech, alwaysOpen: examsAlwaysOpen, markWordsDue: (u, ids, d) => vocab.markDue(u, ids, d) });

  // ---------- daily 60-minute lesson (phase 2) ----------
  const daily = registerDaily(app, {
    db, auth, HttpError, tx, localDate, recordLesson, clock, timeScale, graceMs,
    onReviewAnswers: (userId, pairs, today) => pairs.forEach(([en, ok]) => vocab.recordByEn(userId, en, ok, today)),
    hasPath: (userId) => Boolean(q.path.get(userId)),
  });

  // ---------- professional English + smart coach (phase 7) ----------
  const career = registerCareer(app, { db, auth, HttpError, localDate, ai, vocab, speech });
  const coach = registerCoach(app, {
    db, auth, localDate,
    getExamSummary: (u, d) => exams.summary(u, d),
    getCareerSummary: (u, d) => career.summary(u, d),
    getDailySummary: (u, d) => daily.summary(u, d),
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found')));

  // ---------- static client (production build) ----------
  if (clientDist && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  return app;
}
