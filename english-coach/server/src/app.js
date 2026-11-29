import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import { tx } from './db.js';
import { SECTIONS, publicQuestions, grade, QUESTIONS } from './data/placement.js';
import { STAGES, LEVEL_TO_STAGE, LEVEL_INFO, WORDS_PER_LESSON, dailyPlan, totalLessons } from './data/curriculum.js';

const COOKIE = 'ec_token';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GOALS = ['fluent_speaking', 'work', 'travel', 'study', 'exams'];
const SELF_LEVELS = ['absolute_beginner', 'beginner', 'intermediate', 'advanced'];

class HttpError extends Error {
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

export function createApp({ db, secret, clientDist, secureCookies = false }) {
  const app = express();
  app.disable('x-powered-by');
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
    wordCount: db.prepare('SELECT COUNT(*) AS n FROM learned_words WHERE user_id = ?'),
    learnedSet: db.prepare('SELECT word FROM learned_words WHERE user_id = ?'),
    studyDates: db.prepare('SELECT study_date FROM study_days WHERE user_id = ? ORDER BY study_date DESC'),
    stageCompletions: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ? AND stage_index = ?'),
    totalCompletions: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ?'),
    completionOnDate: db.prepare('SELECT * FROM lesson_completions WHERE user_id = ? AND study_date = ? ORDER BY id DESC LIMIT 1'),
  };

  function issue(res, userId) {
    const token = jwt.sign({ sub: userId }, secret, { expiresIn: '30d' });
    res.cookie(COOKIE, token, {
      httpOnly: true, sameSite: 'lax', secure: secureCookies, maxAge: 30 * 24 * 3600 * 1000, path: '/',
    });
  }

  function auth(req, _res, next) {
    try {
      const payload = jwt.verify(req.cookies?.[COOKIE] || '', secret);
      const user = q.userById.get(payload.sub);
      if (!user) throw new Error('gone');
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

  function buildTodayLesson(userId, today) {
    const p = q.path.get(userId);
    if (!p) throw new HttpError(409, 'placement_required');
    const prof = q.profile.get(userId);
    const idx = p.current_stage_index;
    const stage = STAGES[idx];
    const learned = new Set(q.learnedSet.all(userId).map((r) => r.word));
    const doneToday = q.completionOnDate.get(userId, today);
    const lessonNo = q.stageCompletions.get(userId, idx).n + 1;
    let words = stage.words.filter((x) => !learned.has(x.en)).slice(0, WORDS_PER_LESSON);
    const isReview = words.length === 0;
    if (isReview) words = stage.words.slice(0, WORDS_PER_LESSON); // stage bank exhausted → review set
    return {
      stageIndex: idx,
      stage: { id: stage.id, cefr: stage.cefr, title: stage.title },
      lessonNo: Math.min(lessonNo, stage.lessons),
      totalLessons: stage.lessons,
      isReview,
      completedToday: Boolean(doneToday),
      plan: dailyPlan(prof.daily_minutes),
      words,
    };
  }

  // ---------- auth ----------
  app.post('/api/auth/register', (req, res) => {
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
    const user = typeof email === 'string' ? q.userByEmail.get(email.trim().toLowerCase()) : null;
    if (!user || typeof password !== 'string' || !bcrypt.compareSync(password, user.password_hash)) {
      throw new HttpError(401, 'invalid_credentials');
    }
    issue(res, user.id);
    res.json({ user: q.userById.get(user.id) });
  });

  app.post('/api/auth/logout', (_req, res) => {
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
      wordsLearned: q.wordCount.get(req.user.id).n,
      lessonsCompleted: q.totalCompletions.get(req.user.id).n,
      ...streakInfo(req.user.id, today),
    });
  });

  // ---------- daily lesson ----------
  app.get('/api/lesson/today', auth, (req, res) => {
    res.json({ lesson: buildTodayLesson(req.user.id, localDate(req.query.today)) });
  });

  app.post('/api/lesson/complete', auth, (req, res) => {
    const today = localDate(req.body?.today);
    const minutes = Number.isInteger(req.body?.minutes) ? Math.min(Math.max(req.body.minutes, 0), 240) : 0;
    const lesson = buildTodayLesson(req.user.id, today);
    if (lesson.completedToday) throw new HttpError(409, 'already_completed_today');
    const allowed = new Set(lesson.words.map((x) => x.en));
    const learned = Array.isArray(req.body?.learnedWords) ? req.body.learnedWords.filter((x) => allowed.has(x)) : [];
    const userId = req.user.id;
    tx(db, () => {
      db.prepare(`INSERT INTO lesson_completions (user_id, stage_index, lesson_no, study_date, minutes) VALUES (?, ?, ?, ?, ?)`)
        .run(userId, lesson.stageIndex, q.stageCompletions.get(userId, lesson.stageIndex).n + 1, today, minutes);
      db.prepare(`INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?)
        ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes`).run(userId, today, minutes);
      const ins = db.prepare('INSERT OR IGNORE INTO learned_words (user_id, word) VALUES (?, ?)');
      for (const word of learned) ins.run(userId, word);
      // Advance to the next stage when this one is finished.
      const stage = STAGES[lesson.stageIndex];
      if (q.stageCompletions.get(userId, lesson.stageIndex).n >= stage.lessons && lesson.stageIndex < STAGES.length - 1) {
        db.prepare('UPDATE learning_paths SET current_stage_index = ? WHERE user_id = ?').run(lesson.stageIndex + 1, userId);
      }
    });
    res.status(201).json({ ok: true, wordsLearned: q.wordCount.get(userId).n, ...streakInfo(userId, today), path: pathDto(userId) });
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
