/**
 * Phase 4 — listening through real videos.
 * Clips are freely licensed files streamed from Wikimedia Commons (public domain / CC BY-SA, see data/videos.ts).
 * English lines + timings come from each file's own Commons subtitles; Arabic translations, key words and questions were written for the app.
 * Quizzes are graded here (answers never reach the UI); progress is stored per user.
 */
import type { DB } from './db';
import { AppError } from './store';
import { VIDEOS, LEVELS } from './data/videos';
import { WORD_BY_EN } from './data/wordBank';
import type { VideoDetail, VideoLevel, VideoLibrary, VideoProgress, VideoQuizResult } from '../shared/videos';

const PLACEMENT_TO_LEVEL: Record<string, VideoLevel> = { pre_a1: 'beginner', a1: 'beginner', a2: 'elementary', b1: 'intermediate', b2: 'advanced' };
type Row = { video_id: string; watched: number; attempts: number; best_score: number | null; last_score: number | null; quiz_total: number | null };

export function createVideos(db: DB, o: { today: () => string; addWord: (userId: number, wordId: string) => boolean; inNotebook: (userId: number, wordId: string) => boolean; getLevel?: (userId: number) => VideoLevel | null }) {
  const q = {
    progress: db.prepare('SELECT * FROM video_progress WHERE user_id = ?'),
    one: db.prepare('SELECT * FROM video_progress WHERE user_id = ? AND video_id = ?'),
    watched: db.prepare(`INSERT INTO video_progress (user_id, video_id, watched, watched_date) VALUES (?, ?, 1, ?)
      ON CONFLICT(user_id, video_id) DO UPDATE SET watched = 1, watched_date = COALESCE(watched_date, excluded.watched_date)`),
    quiz: db.prepare(`UPDATE video_progress SET attempts = attempts + 1, last_score = ?, best_score = MAX(COALESCE(best_score, 0), ?),
      quiz_total = ?, quiz_date = ? WHERE user_id = ? AND video_id = ?`),
    path: db.prepare('SELECT level FROM learning_paths WHERE user_id = ?'),
  };
  const progressDto = (p?: Row): VideoProgress => (p
    ? { watched: Boolean(p.watched), attempts: p.attempts, bestScore: p.best_score, lastScore: p.last_score, quizTotal: p.quiz_total, completed: Boolean(p.watched) && p.best_score != null }
    : { watched: false, attempts: 0, bestScore: null, lastScore: null, quizTotal: null, completed: false });
  const find = (id: unknown) => { const v = VIDEOS.find((x) => x.id === id); if (!v) throw new AppError('video_not_found'); return v; };
  const one = (userId: number, id: string) => q.one.get(userId, id) as unknown as Row | undefined;

  function library(userId: number): VideoLibrary {
    const prog = Object.fromEntries((q.progress.all(userId) as unknown as Row[]).map((p) => [p.video_id, p]));
    const placement = (q.path.get(userId) as { level?: string } | undefined)?.level ?? '';
    return {
      // the smart coach's current difficulty (it starts from the placement level and moves with results)
      recommendedLevel: o.getLevel?.(userId) ?? PLACEMENT_TO_LEVEL[placement] ?? 'beginner',
      levels: LEVELS.map((l) => ({ ...l, total: VIDEOS.filter((v) => v.level === l.id).length, completed: VIDEOS.filter((v) => v.level === l.id && progressDto(prog[v.id]).completed).length })),
      videos: VIDEOS.map((v) => ({ id: v.id, level: v.level, title: v.title, topic: v.topic, duration: v.duration, poster: v.media.poster, cueCount: v.cues.length, questionCount: v.questions.length, progress: progressDto(prog[v.id]) })),
    };
  }

  function detail(userId: number, id: unknown): { video: VideoDetail; progress: VideoProgress } {
    const v = find(id);
    const { questions, ...rest } = v;
    return {
      video: {
        ...rest,
        keywords: v.keywords.map((k) => { const w = WORD_BY_EN.get(k.en.toLowerCase()); return { ...k, wordId: w?.id ?? null, inNotebook: w ? o.inNotebook(userId, w.id) : false }; }),
        questions: questions.map(({ answer: _a, ...x }) => x),
      },
      progress: progressDto(one(userId, v.id)),
    };
  }

  function watched(userId: number, id: unknown): VideoProgress {
    const v = find(id);
    q.watched.run(userId, v.id, o.today());
    return progressDto(one(userId, v.id));
  }

  function quiz(userId: number, id: unknown, a: unknown): { result: VideoQuizResult; progress: VideoProgress } {
    const v = find(id);
    if (!one(userId, v.id)?.watched) throw new AppError('watch_first');
    if (!Array.isArray(a) || a.length !== v.questions.length || !a.every((x, i) => Number.isInteger(x) && x >= 0 && x < v.questions[i].options.length)) throw new AppError('answer_all_questions');
    const score = a.reduce((n: number, x: number, i: number) => n + (x === v.questions[i].answer ? 1 : 0), 0);
    q.quiz.run(score, score, v.questions.length, o.today(), userId, v.id);
    return {
      result: { score, total: v.questions.length, answers: a as number[], correct: v.questions.map((x) => x.answer), cues: v.questions.map((x) => x.cue) },
      progress: progressDto(one(userId, v.id)),
    };
  }

  /** Add a highlighted keyword to the vocabulary notebook (spaced repetition starts today). */
  function keyword(userId: number, id: unknown, en: unknown) {
    const v = find(id);
    const k = v.keywords.find((x) => x.en.toLowerCase() === String(en ?? '').toLowerCase());
    const w = k && WORD_BY_EN.get(k.en.toLowerCase());
    if (!w) throw new AppError('word_not_in_bank');
    return { added: o.addWord(userId, w.id), wordId: w.id };
  }

  function summary(userId: number) {
    const prog = q.progress.all(userId) as unknown as Row[];
    return { watched: prog.filter((p) => p.watched).length, completed: prog.filter((p) => p.watched && p.best_score != null).length, total: VIDEOS.length };
  }

  return { library, detail, watched, quiz, keyword, summary };
}
export type Videos = ReturnType<typeof createVideos>;
