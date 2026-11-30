/**
 * Phase 7 — the adaptive "smart coach".
 * Watches real results (exams, video quizzes, spaced-repetition answers, voice-tutor sessions, career progress)
 * and personalises the learner's day:
 *   - weak listening      → extra video listening at the right level (first in the plan)
 *   - weak conversation   → extra voice practice with the AI tutor
 *   - forgetting words    → more review and FEWER new words per day (the daily word set really gets smaller)
 *   - strong results      → content difficulty goes up one step (videos, tutor level), at most once a week
 *   - weak results        → difficulty goes down one step, so the learner is never stuck
 * assess() and buildPlan() are pure (tested); createCoach() gathers data and stores the difficulty history.
 */
import type { DB } from './db';
import { VIDEOS, LEVELS } from './data/videos';
import type { CoachDto, CoachPlanItem, CoachSkill, CoachSkillState } from '../shared/career';
import type { Bi } from '../shared/course';

export const DIFFICULTY = LEVELS.map((l) => l.id);              // beginner, elementary, intermediate, advanced
export const DIFF_TO_TUTOR_LEVEL = ['pre_a1', 'a2', 'b1', 'b2'];  // never lower than the learner's own level (see main.ts)
const PLACEMENT_TO_DIFF: Record<string, number> = { pre_a1: 0, a1: 0, a2: 1, b1: 2, b2: 3 };
export const WEAK = 60;
export const STRONG = 85;
const STEP_DAYS = 7;

const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
export function addDays(date: string, n: number) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

export interface AssessInput {
  examSkills: Record<string, number>; examOveralls: number[]; videoScores: { pct: number; level: string }[];
  reviews: { total: number; wrong: number }; forgotten: number; due: number;
  tutor: { minutes7: number; sessions7: number; pron: number | null };
  difficulty: number; changedDate: string | null; today: string;
}
export interface Assessment { skills: Record<CoachSkill, CoachSkillState>; performance: number | null; evidence: number; difficulty: number; change: 'up' | 'down' | null; wordsCap: number | null }

/** Pure assessment of listening, conversation and memory, the gradual difficulty step and the new-words cap. */
export function assess(input: AssessInput): Assessment {
  const ex = input.examSkills || {};
  const vids = input.videoScores || [];
  const listeningSrc = [ex.listening, avg(vids.slice(0, 5).map((v) => v.pct))];
  const listening = avg(listeningSrc);
  const convSrc = [ex.conversation, ex.pronunciation, input.tutor?.pron];
  const conversation = avg(convSrc);
  const reviews = input.reviews || { total: 0, wrong: 0 };
  const retention = reviews.total >= 8 ? Math.round(100 - (reviews.wrong / reviews.total) * 100) : null;
  const memory = avg([retention, ex.vocabulary]);
  const status = (score: number | null): CoachSkillState['status'] => (score == null ? 'unknown' : score < WEAK ? 'weak' : score >= STRONG ? 'strong' : 'ok');
  const skills: Record<CoachSkill, CoachSkillState> = {
    listening: { score: listening, status: status(listening), evidence: listeningSrc.filter((x) => x != null).length },
    conversation: { score: conversation, status: status(conversation), evidence: convSrc.filter((x) => x != null).length, minutes7: input.tutor?.minutes7 || 0 },
    memory: { score: memory, status: status(memory), evidence: [retention, ex.vocabulary].filter((x) => x != null).length, retention, forgotten: input.forgotten || 0, due: input.due || 0 },
  };
  // forgetting many words is a weakness even before an exam
  if ((input.forgotten || 0) >= 8) skills.memory.status = 'weak';

  // ----- difficulty (gradual: at most one step a week, only with enough evidence) -----
  const signals = [input.examOveralls?.[0], avg(vids.filter((v) => v.level === DIFFICULTY[input.difficulty]).slice(0, 3).map((v) => v.pct)), listening, conversation, memory];
  const performance = avg(signals);
  const evidence = signals.filter((x) => x != null).length;
  let difficulty = input.difficulty;
  let change: Assessment['change'] = null;
  const canStep = !input.changedDate || daysBetween(input.changedDate, input.today) >= STEP_DAYS;
  const noWeak = Object.values(skills).every((s) => s.status !== 'weak');
  if (canStep && evidence >= 2 && performance! >= STRONG && noWeak && difficulty < DIFFICULTY.length - 1) { difficulty += 1; change = 'up'; }
  else if (canStep && evidence >= 2 && performance! < 50 && difficulty > 0) { difficulty -= 1; change = 'down'; }

  // ----- new words per day: fewer when forgetting, never more than the learner's own setting -----
  const wordsCap = skills.memory.status === 'weak' || (input.due || 0) >= 25 ? 5 : null;
  return { skills, performance, evidence, difficulty, change, wordsCap };
}

export interface PlanCtx {
  hasPath: boolean; lessonDoneToday: boolean; lessonLink: string; due: number;
  nextVideo: { id: string; title: Bi; level: string } | null; pendingReviews: number; examDue: 'weekly' | 'monthly' | null;
  careerNext: { id: string; icon: string; title: Bi } | null;
}
/** Today's plan: ordered tasks, each linked to the real page that does it. Weak skills come first. */
export function buildPlan(a: Assessment, ctx: PlanCtx): CoachPlanItem[] {
  const items: CoachPlanItem[] = [];
  if (!ctx.lessonDoneToday && ctx.hasPath) items.push({ id: 'lesson', kind: 'lesson', minutes: 60, link: ctx.lessonLink, reason: 'base' });
  if (a.skills.memory.status === 'weak' || ctx.due > 0) {
    const weak = a.skills.memory.status === 'weak';
    items.push({ id: 'review', kind: 'review', minutes: weak ? 15 : 5, link: '/words/review', reason: weak ? 'memory_weak' : 'due', count: ctx.due });
  }
  if ((a.skills.listening.status === 'weak' || a.skills.listening.status === 'unknown') && ctx.nextVideo) {
    const weak = a.skills.listening.status === 'weak';
    items.push({ id: 'listening', kind: 'listening', minutes: weak ? 15 : 10, link: `/videos/${ctx.nextVideo.id}`, video: ctx.nextVideo, reason: weak ? 'listening_weak' : 'listening_unknown' });
  }
  if (a.skills.conversation.status === 'weak' || (a.skills.conversation.minutes7 ?? 0) < 40) {
    const weak = a.skills.conversation.status === 'weak';
    items.push({ id: 'voice', kind: 'voice', minutes: weak ? 20 : 10, link: '/tutor', reason: weak ? 'conversation_weak' : 'conversation_practice' });
  }
  if (ctx.pendingReviews > 0) items.push({ id: 'exam-review', kind: 'exam_review', minutes: 10, link: '/exams', reason: 'exam_review', count: ctx.pendingReviews });
  if (ctx.examDue) items.push({ id: 'exam', kind: 'exam', minutes: 20, link: '/exams', reason: `exam_${ctx.examDue}` });
  if (ctx.careerNext) items.push({ id: 'career', kind: 'career', minutes: 10, link: `/career/units/${ctx.careerNext.id}`, unit: ctx.careerNext, reason: 'career' });
  const weight = (it: CoachPlanItem) => (it.reason.endsWith('_weak') ? 0 : it.kind === 'lesson' ? 1 : 2);
  return items.sort((x, y) => weight(x) - weight(y));
}

type StateRow = { difficulty: number; changed_date: string; history: string };
export function createCoach(db: DB, o: {
  today: () => string;
  dailySummary: (u: number) => { currentDay: number | null; finished: boolean } | null;
  examSummary: (u: number) => { weekly: { status: string }; monthly: { status: string }; pendingReviews: number } | null;
  careerNext: (u: number) => { id: string; icon: string; title: Bi } | null;
}) {
  const q = {
    state: db.prepare('SELECT * FROM coach_state WHERE user_id = ?'),
    insert: db.prepare('INSERT INTO coach_state (user_id, difficulty, changed_date, history) VALUES (?, ?, ?, ?)'),
    update: db.prepare('UPDATE coach_state SET difficulty = ?, changed_date = ?, history = ? WHERE user_id = ?'),
    path: db.prepare('SELECT level FROM learning_paths WHERE user_id = ?'),
    exams: db.prepare("SELECT overall, report FROM exams WHERE user_id = ? AND status = 'completed' ORDER BY id DESC LIMIT 5"),
    videos: db.prepare('SELECT video_id, last_score, quiz_total FROM video_progress WHERE user_id = ? AND quiz_total > 0 ORDER BY quiz_date DESC'),
    videoProg: db.prepare('SELECT video_id, best_score, watched FROM video_progress WHERE user_id = ?'),
    reviews: db.prepare('SELECT COUNT(*) AS total, SUM(1 - correct) AS wrong FROM review_log WHERE user_id = ? AND study_date >= ?'),
    words: db.prepare('SELECT SUM(last_result = 0) AS forgotten, SUM(due_date <= ?) AS dueToday FROM user_words WHERE user_id = ?'),
    lessonToday: db.prepare("SELECT 1 AS x FROM daily_sessions WHERE user_id = ? AND status = 'completed' AND study_date = ?"),
    tutor: db.prepare('SELECT duration_ms, report FROM tutor_sessions WHERE user_id = ? AND study_date >= ?'),
    tutorPron: db.prepare(`SELECT t.pron FROM tutor_turns t JOIN tutor_sessions s ON s.id = t.session_id
      WHERE s.user_id = ? AND s.study_date >= ? AND t.role = 'learner' AND t.pron IS NOT NULL`),
  };
  const j = <T>(s: unknown): T | null => { try { return s ? JSON.parse(String(s)) as T : null; } catch { return null; } };

  function stateFor(userId: number, today: string): StateRow {
    let s = q.state.get(userId) as unknown as StateRow | undefined;
    if (!s) {
      const base = PLACEMENT_TO_DIFF[(q.path.get(userId) as { level?: string } | undefined)?.level ?? ''] ?? 0;
      q.insert.run(userId, base, today, JSON.stringify([{ date: today, difficulty: base, change: 'start' }]));
      s = q.state.get(userId) as unknown as StateRow;
    }
    return s;
  }

  function gather(userId: number, today: string, state: StateRow): AssessInput {
    const exams = q.exams.all(userId) as { overall: number; report: string }[];
    const examSkills: Record<string, number> = {};
    for (const e of exams) for (const s of j<{ sections: { skill: string; score: number; assessed: boolean }[] }>(e.report)?.sections || []) if (s.assessed && examSkills[s.skill] == null) examSkills[s.skill] = s.score;
    const vmap = new Map(VIDEOS.map((v) => [v.id, v]));
    const videoScores = (q.videos.all(userId) as { video_id: string; last_score: number; quiz_total: number }[]).filter((r) => vmap.has(r.video_id)).map((r) => ({ pct: Math.round((r.last_score / r.quiz_total) * 100), level: vmap.get(r.video_id)!.level }));
    const rv = q.reviews.get(userId, addDays(today, -14)) as { total: number; wrong: number | null };
    const since = addDays(today, -6);
    const tutorRows = q.tutor.all(userId, since) as { duration_ms: number }[];
    const pron = (q.tutorPron.all(userId, since) as { pron: string }[]).map((r) => j<{ pronScore?: number }>(r.pron)?.pronScore).filter((x): x is number => typeof x === 'number');
    const ws = q.words.get(today, userId) as { forgotten: number | null; dueToday: number | null };
    return {
      examSkills, examOveralls: exams.map((e) => e.overall), videoScores,
      reviews: { total: rv.total || 0, wrong: rv.wrong || 0 }, forgotten: ws.forgotten || 0, due: ws.dueToday || 0,
      tutor: { minutes7: Math.round(tutorRows.reduce((n, t) => n + t.duration_ms, 0) / 60000), sessions7: tutorRows.length, pron: avg(pron) },
      difficulty: state.difficulty, changedDate: state.changed_date, today,
    };
  }

  /** Assess, apply a difficulty step if earned (saved with its reason), and return everything the UI needs. */
  function evaluate(userId: number, apply = true) {
    if (!q.path.get(userId)) return null;
    const today = o.today();
    const state = stateFor(userId, today);
    const input = gather(userId, today, state);
    const a = assess(input);
    let history = j<CoachDto['history']>(state.history) || [];
    let changedDate = state.changed_date;
    if (apply && a.change) {
      history = [...history, { date: today, difficulty: a.difficulty, change: a.change, performance: a.performance }].slice(-20);
      q.update.run(a.difficulty, today, JSON.stringify(history), userId);
      changedDate = today;
    }
    return { a: apply ? a : { ...a, difficulty: state.difficulty, change: null }, input, history, changedDate };
  }

  function nextVideo(userId: number, difficulty: number) {
    const prog = new Map((q.videoProg.all(userId) as { video_id: string; best_score: number | null; watched: number }[]).map((r) => [r.video_id, r]));
    const notDone = (v: (typeof VIDEOS)[number]) => !(prog.get(v.id)?.watched && prog.get(v.id)?.best_score != null);
    const atLevel = VIDEOS.filter((v) => v.level === DIFFICULTY[difficulty]);
    const easier = VIDEOS.filter((v) => DIFFICULTY.indexOf(v.level) < difficulty).reverse();
    const v = atLevel.find(notDone) || easier.find(notDone) || atLevel[0] || VIDEOS[0];
    return { id: v.id, title: v.title, level: v.level };
  }

  function plan(userId: number): CoachDto | null {
    const ev = evaluate(userId);
    if (!ev) return null;
    const { a, input, history, changedDate } = ev;
    const today = o.today();
    const exams = o.examSummary(userId);
    const daily = o.dailySummary(userId);
    const items = buildPlan(a, {
      hasPath: Boolean(daily?.currentDay) && !daily?.finished,
      lessonDoneToday: Boolean(q.lessonToday.get(userId, today)),
      lessonLink: daily?.currentDay ? `/lessons/${daily.currentDay}` : '/lessons',
      due: input.due, nextVideo: nextVideo(userId, a.difficulty), pendingReviews: exams?.pendingReviews || 0,
      examDue: exams?.monthly.status === 'available' ? 'monthly' : exams?.weekly.status === 'available' ? 'weekly' : null,
      careerNext: o.careerNext(userId),
    });
    return {
      skills: a.skills, performance: a.performance,
      difficulty: { index: a.difficulty, level: DIFFICULTY[a.difficulty], tutorLevel: DIFF_TO_TUTOR_LEVEL[a.difficulty], changedNow: a.change, nextStepDate: addDays(changedDate, STEP_DAYS) },
      wordsCap: a.wordsCap, plan: items, totalMinutes: items.reduce((n, it) => n + it.minutes, 0), history,
    };
  }

  return {
    plan,
    /** Current content level index (0..3): videos (recommended level) and the voice tutor follow it. */
    difficulty(userId: number) { const ev = evaluate(userId); return ev ? ev.a.difficulty : null; },
    /** Max new words per day right now (null = learner's own setting). */
    wordsCap(userId: number) { const ev = evaluate(userId, false); return ev ? ev.a.wordsCap : null; },
  };
}
export type Coach = ReturnType<typeof createCoach>;
