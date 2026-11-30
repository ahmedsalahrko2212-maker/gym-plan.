/**
 * Phase 4 — listening through real videos.
 * Videos are freely licensed files streamed from Wikimedia Commons (see data/videos.js for sources & licences).
 * Comprehension quizzes are graded on the server; progress is stored per user.
 */
import { VIDEOS, LEVELS } from './data/videos.js';
import { WORD_BY_EN } from './data/wordBank.js';

const PLACEMENT_TO_LEVEL = { pre_a1: 'beginner', a1: 'beginner', a2: 'elementary', b1: 'intermediate', b2: 'advanced' };

export function registerVideos(app, { db, auth, HttpError, localDate, addWordToNotebook, getLevel = () => null }) {
  const q = {
    progress: db.prepare('SELECT * FROM video_progress WHERE user_id = ?'),
    one: db.prepare('SELECT * FROM video_progress WHERE user_id = ? AND video_id = ?'),
    watched: db.prepare(`INSERT INTO video_progress (user_id, video_id, watched, watched_date) VALUES (?, ?, 1, ?)
      ON CONFLICT(user_id, video_id) DO UPDATE SET watched = 1, watched_date = COALESCE(watched_date, excluded.watched_date)`),
    quiz: db.prepare(`UPDATE video_progress SET attempts = attempts + 1, last_score = ?, best_score = MAX(COALESCE(best_score, 0), ?),
      quiz_total = ?, quiz_date = ? WHERE user_id = ? AND video_id = ?`),
    path: db.prepare('SELECT level FROM learning_paths WHERE user_id = ?'),
  };

  const progressDto = (p) => (p ? {
    watched: Boolean(p.watched), attempts: p.attempts, bestScore: p.best_score, lastScore: p.last_score, quizTotal: p.quiz_total,
    completed: Boolean(p.watched) && p.best_score != null,
  } : { watched: false, attempts: 0, bestScore: null, lastScore: null, quizTotal: null, completed: false });

  const summaryDto = (v, p) => ({
    id: v.id, level: v.level, title: v.title, topic: v.topic, duration: v.duration, poster: v.media.poster,
    cueCount: v.cues.length, questionCount: v.questions.length, progress: progressDto(p),
  });

  const find = (id) => {
    const v = VIDEOS.find((x) => x.id === id);
    if (!v) throw new HttpError(404, 'video_not_found');
    return v;
  };

  app.get('/api/videos', auth, (req, res) => {
    const prog = Object.fromEntries(q.progress.all(req.user.id).map((p) => [p.video_id, p]));
    const placement = q.path.get(req.user.id)?.level;
    res.json({
      // the smart coach's current difficulty (it starts from the placement level and moves with results)
      recommendedLevel: getLevel(req.user.id, localDate(req.query.today)) || PLACEMENT_TO_LEVEL[placement] || 'beginner',
      levels: LEVELS.map((l) => ({
        ...l,
        total: VIDEOS.filter((v) => v.level === l.id).length,
        completed: VIDEOS.filter((v) => v.level === l.id && progressDto(prog[v.id]).completed).length,
      })),
      videos: VIDEOS.map((v) => summaryDto(v, prog[v.id])),
    });
  });

  app.get('/api/videos/:id', auth, (req, res) => {
    const v = find(req.params.id);
    const { questions, ...rest } = v;
    res.json({
      video: {
        ...rest,
        // keywords that exist in the word bank can be added to the personal notebook
        keywords: v.keywords.map((k) => ({ ...k, wordId: WORD_BY_EN.get(k.en.toLowerCase())?.id || null })),
        questions: questions.map(({ answer, ...qq }) => qq),
      },
      progress: progressDto(q.one.get(req.user.id, v.id)),
    });
  });

  app.post('/api/videos/:id/watched', auth, (req, res) => {
    const v = find(req.params.id);
    q.watched.run(req.user.id, v.id, localDate(req.body?.today));
    res.json({ progress: progressDto(q.one.get(req.user.id, v.id)) });
  });

  app.post('/api/videos/:id/quiz', auth, (req, res) => {
    const v = find(req.params.id);
    const p = q.one.get(req.user.id, v.id);
    if (!p?.watched) throw new HttpError(409, 'watch_first');
    const a = req.body?.answers;
    if (!Array.isArray(a) || a.length !== v.questions.length
      || !a.every((x, i) => Number.isInteger(x) && x >= 0 && x < v.questions[i].options.length)) {
      throw new HttpError(400, 'answer_all_questions');
    }
    const score = a.reduce((n, x, i) => n + (x === v.questions[i].answer ? 1 : 0), 0);
    q.quiz.run(score, score, v.questions.length, localDate(req.body?.today), req.user.id, v.id);
    res.json({
      result: { score, total: v.questions.length, answers: a, correct: v.questions.map((qq) => qq.answer), cues: v.questions.map((qq) => qq.cue ?? null) },
      progress: progressDto(q.one.get(req.user.id, v.id)),
    });
  });

  /** Add a highlighted keyword to the vocabulary notebook. */
  app.post('/api/videos/:id/keyword', auth, (req, res) => {
    const v = find(req.params.id);
    const k = v.keywords.find((x) => x.en.toLowerCase() === String(req.body?.en || '').toLowerCase());
    const w = k && WORD_BY_EN.get(k.en.toLowerCase());
    if (!w) throw new HttpError(404, 'word_not_in_bank');
    const added = addWordToNotebook(req.user.id, w.id, localDate(req.body?.today));
    res.json({ added, wordId: w.id });
  });

  return {
    summary(userId) {
      const prog = q.progress.all(userId);
      return { watched: prog.filter((p) => p.watched).length, completed: prog.filter((p) => p.watched && p.best_score != null).length, total: VIDEOS.length };
    },
  };
}
