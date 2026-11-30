/**
 * Phase 7 — adaptive "smart coach".
 * Watches real results (exams, video quizzes, spaced-repetition answers, voice-tutor sessions, career quizzes)
 * and personalises the learner's day:
 *   - weak listening      → extra video listening at the right level (first in the plan)
 *   - weak conversation   → extra voice practice with the AI tutor (+ pronunciation focus)
 *   - forgetting words    → more review and FEWER new words per day (the daily word set really gets smaller)
 *   - strong results      → content difficulty goes up one step (videos, tutor level), at most once a week
 *   - weak results        → difficulty goes down one step, so the learner is never stuck
 * assess() is pure (tested); registerCoach() gathers data and stores the difficulty history.
 */
import { VIDEOS, LEVELS } from './data/videos.js';
import { UNITS } from './data/professional.js';

export const DIFFICULTY = LEVELS.map((l) => l.id);            // beginner, elementary, intermediate, advanced
export const DIFF_TO_TUTOR_LEVEL = ['pre_a1', 'a2', 'b1', 'b2']; // never lower than the placement level (see tutor routes)
const PLACEMENT_TO_DIFF = { pre_a1: 0, a1: 0, a2: 1, b1: 2, b2: 3 };
export const WEAK = 60;
export const STRONG = 85;
const STEP_DAYS = 7;

const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
function daysBetween(a, b) { return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000); }
function addDays(date, n) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/**
 * Pure assessment.
 * input: { examSkills: {skill: score}, examOveralls: [latest first], videoScores: [{pct, level}], reviews: {total, wrong},
 *          forgotten, due, tutor: {minutes7, sessions7, pron}, difficulty, changedDate, today, placementDiff }
 */
export function assess(input) {
  const ex = input.examSkills || {};
  const vids = input.videoScores || [];
  const listeningSrc = [ex.listening, avg(vids.slice(0, 5).map((v) => v.pct))];
  const listening = avg(listeningSrc);
  const conversation = avg([ex.conversation, ex.pronunciation, input.tutor?.pron]);
  const reviews = input.reviews || { total: 0, wrong: 0 };
  const retention = reviews.total >= 8 ? Math.round(100 - (reviews.wrong / reviews.total) * 100) : null;
  const memory = avg([retention, ex.vocabulary]);
  const skills = {
    listening: { score: listening, evidence: listeningSrc.filter((x) => x != null).length },
    conversation: { score: conversation, evidence: [ex.conversation, ex.pronunciation, input.tutor?.pron].filter((x) => x != null).length, minutes7: input.tutor?.minutes7 || 0 },
    memory: { score: memory, evidence: [retention, ex.vocabulary].filter((x) => x != null).length, retention, forgotten: input.forgotten || 0, due: input.due || 0 },
  };
  for (const s of Object.values(skills)) s.status = s.score == null ? 'unknown' : s.score < WEAK ? 'weak' : s.score >= STRONG ? 'strong' : 'ok';
  // forgetting many words is a weakness even before an exam
  if ((input.forgotten || 0) >= 8 && skills.memory.status !== 'weak') skills.memory.status = 'weak';

  // ----- difficulty (gradual) -----
  const overallSignals = [input.examOveralls?.[0], avg(vids.filter((v) => v.level === DIFFICULTY[input.difficulty]).slice(0, 3).map((v) => v.pct)), listening, conversation, memory];
  const performance = avg(overallSignals);
  const evidence = overallSignals.filter((x) => x != null).length;
  let difficulty = input.difficulty;
  let change = null;
  const canStep = !input.changedDate || daysBetween(input.changedDate, input.today) >= STEP_DAYS;
  const noWeak = Object.values(skills).every((s) => s.status !== 'weak');
  if (canStep && evidence >= 2 && performance >= STRONG && noWeak && difficulty < DIFFICULTY.length - 1) { difficulty += 1; change = 'up'; }
  else if (canStep && evidence >= 2 && performance < 50 && difficulty > 0) { difficulty -= 1; change = 'down'; }

  // ----- new words per day: fewer when forgetting, never more than the learner's own setting -----
  let wordsCap = null;
  if (skills.memory.status === 'weak' || (input.due || 0) >= 25) wordsCap = 5;

  return { skills, performance, evidence, difficulty, change, wordsCap, nextStepDate: input.changedDate ? addDays(input.changedDate, STEP_DAYS) : null };
}

/** Today's plan: ordered tasks, each linked to the real page that does it. */
export function buildPlan(a, ctx) {
  const items = [];
  const push = (it) => items.push(it);
  const lvl = DIFFICULTY[a.difficulty];
  if (!ctx.lessonDoneToday && ctx.hasPath) push({ id: 'lesson', kind: 'lesson', minutes: 60, link: ctx.lessonLink, reason: 'base' });
  if (a.skills.memory.status === 'weak' || ctx.due > 0) {
    push({ id: 'review', kind: 'review', minutes: a.skills.memory.status === 'weak' ? 15 : 5, link: '/words/review', reason: a.skills.memory.status === 'weak' ? 'memory_weak' : 'due', count: ctx.due });
  }
  if (a.skills.listening.status === 'weak' || a.skills.listening.status === 'unknown') {
    const v = ctx.nextVideo;
    if (v) push({ id: 'listening', kind: 'listening', minutes: a.skills.listening.status === 'weak' ? 15 : 10, link: `/videos/${v.id}`, video: { id: v.id, title: v.title, level: v.level }, reason: a.skills.listening.status === 'weak' ? 'listening_weak' : 'listening_unknown' });
  }
  if (a.skills.conversation.status === 'weak' || a.skills.conversation.minutes7 < 40) {
    push({ id: 'voice', kind: 'voice', minutes: a.skills.conversation.status === 'weak' ? 20 : 10, link: '/tutor', reason: a.skills.conversation.status === 'weak' ? 'conversation_weak' : 'conversation_practice' });
  }
  if (ctx.pendingReviews > 0) push({ id: 'exam-review', kind: 'exam_review', minutes: 10, link: '/exams', reason: 'exam_review', count: ctx.pendingReviews });
  if (ctx.examDue) push({ id: 'exam', kind: 'exam', minutes: 20, link: '/exams', reason: `exam_${ctx.examDue}` });
  if (ctx.careerNext) push({ id: 'career', kind: 'career', minutes: 10, link: `/career/units/${ctx.careerNext.id}`, unit: ctx.careerNext, reason: 'career' });
  // weak skills first (after the base lesson), then the rest in the order above
  const weight = (it) => (it.reason?.endsWith('_weak') ? 0 : it.kind === 'lesson' ? 1 : 2);
  items.sort((x, y) => weight(x) - weight(y));
  return { items, difficulty: lvl };
}

export function registerCoach(app, { db, auth, localDate, getExamSummary, getCareerSummary, getDailySummary }) {
  const q = {
    state: db.prepare('SELECT * FROM coach_state WHERE user_id = ?'),
    insert: db.prepare('INSERT INTO coach_state (user_id, difficulty, changed_date, history) VALUES (?, ?, ?, ?)'),
    update: db.prepare('UPDATE coach_state SET difficulty = ?, changed_date = ?, history = ? WHERE user_id = ?'),
    path: db.prepare('SELECT level FROM learning_paths WHERE user_id = ?'),
    exams: db.prepare("SELECT overall, report FROM exams WHERE user_id = ? AND status = 'completed' ORDER BY id DESC LIMIT 5"),
    videos: db.prepare('SELECT video_id, last_score, quiz_total, quiz_date FROM video_progress WHERE user_id = ? AND quiz_total > 0 ORDER BY quiz_date DESC'),
    videoProg: db.prepare('SELECT video_id, best_score, watched FROM video_progress WHERE user_id = ?'),
    reviews: db.prepare('SELECT COUNT(*) AS total, SUM(1 - correct) AS wrong FROM review_log WHERE user_id = ? AND study_date >= ?'),
    // read directly (not via the vocab module, which asks the coach for its new-words cap)
    words: db.prepare('SELECT SUM(last_result = 0) AS forgotten, SUM(due_date <= ?2) AS dueToday FROM user_words WHERE user_id = ?1'),
    lessonToday: db.prepare("SELECT 1 FROM daily_sessions WHERE user_id = ? AND status = 'completed' AND study_date = ?"),
    tutor: db.prepare("SELECT duration_ms, report FROM tutor_sessions WHERE user_id = ? AND study_date >= ?"),
  };
  const j = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

  function stateFor(userId, today) {
    let s = q.state.get(userId);
    if (!s) {
      const base = PLACEMENT_TO_DIFF[q.path.get(userId)?.level] ?? 0;
      q.insert.run(userId, base, today, JSON.stringify([{ date: today, difficulty: base, change: 'start' }]));
      s = q.state.get(userId);
    }
    return s;
  }

  function gather(userId, today, state) {
    const exams = q.exams.all(userId);
    const examSkills = {};
    // latest assessed score per skill
    for (const e of exams) for (const s of j(e.report)?.sections || []) if (s.assessed && examSkills[s.skill] == null) examSkills[s.skill] = s.score;
    const vmap = Object.fromEntries(VIDEOS.map((v) => [v.id, v]));
    const videoScores = q.videos.all(userId).filter((r) => vmap[r.video_id]).map((r) => ({ pct: Math.round((r.last_score / r.quiz_total) * 100), level: vmap[r.video_id].level }));
    const rv = q.reviews.get(userId, addDays(today, -14));
    const tutorRows = q.tutor.all(userId, addDays(today, -6));
    const pron = tutorRows.map((t) => j(t.report)?.stats?.pronunciation?.pronScore).filter((x) => x != null);
    const vs = q.words.get(userId, today);
    return {
      examSkills, examOveralls: exams.map((e) => e.overall), videoScores,
      reviews: { total: rv.total || 0, wrong: rv.wrong || 0 }, forgotten: vs.forgotten || 0, due: vs.dueToday || 0,
      tutor: { minutes7: Math.round(tutorRows.reduce((n, t) => n + t.duration_ms, 0) / 60000), sessions7: tutorRows.length, pron: avg(pron) },
      difficulty: state.difficulty, changedDate: state.changed_date, today,
    };
  }

  /** Assess, apply a difficulty step if earned (saved with its reason), and return everything the UI needs. */
  function evaluate(userId, today, { apply = true } = {}) {
    if (!q.path.get(userId)) return null;
    const state = stateFor(userId, today);
    const input = gather(userId, today, state);
    const a = assess(input);
    let history = j(state.history) || [];
    if (apply && a.change) {
      history = [...history, { date: today, difficulty: a.difficulty, change: a.change, performance: a.performance }].slice(-20);
      q.update.run(a.difficulty, today, JSON.stringify(history), userId);
    }
    return { a, input, history };
  }

  function nextVideo(userId, difficulty) {
    const prog = Object.fromEntries(q.videoProg.all(userId).map((r) => [r.video_id, r]));
    const notDone = (v) => !(prog[v.id]?.watched && prog[v.id]?.best_score != null);
    const atLevel = VIDEOS.filter((v) => v.level === DIFFICULTY[difficulty]);
    const easier = VIDEOS.filter((v) => DIFFICULTY.indexOf(v.level) < difficulty).reverse();
    return atLevel.find(notDone) || easier.find(notDone) || atLevel[0] || VIDEOS[0];
  }

  function plan(userId, today) {
    const ev = evaluate(userId, today);
    if (!ev) return null;
    const { a, input, history } = ev;
    const exams = getExamSummary(userId, today);
    const daily = getDailySummary(userId, today);
    const career = getCareerSummary(userId, today);
    const p = buildPlan(a, {
      hasPath: Boolean(daily?.currentDay) && !daily.finished,
      lessonDoneToday: Boolean(q.lessonToday.get(userId, today)),
      lessonLink: daily?.currentDay ? `/lesson/${daily.currentDay}` : '/lesson',
      due: input.due,
      nextVideo: nextVideo(userId, a.difficulty),
      pendingReviews: exams?.pendingReviews || 0,
      examDue: exams?.monthly?.status === 'available' ? 'monthly' : exams?.weekly?.status === 'available' ? 'weekly' : null,
      careerNext: career?.next || null,
    });
    return {
      skills: a.skills, performance: a.performance, difficulty: { index: a.difficulty, level: DIFFICULTY[a.difficulty], tutorLevel: DIFF_TO_TUTOR_LEVEL[a.difficulty], changedNow: a.change, nextStepDate: addDays(q.state.get(userId).changed_date, STEP_DAYS) },
      wordsCap: a.wordsCap, plan: p.items, totalMinutes: p.items.reduce((n, it) => n + it.minutes, 0),
      history,
      signals: { examSkills: input.examSkills, reviews: input.reviews, tutor: input.tutor, videoQuizzes: input.videoScores.length },
      careerUnitsTotal: UNITS.length,
    };
  }

  app.get('/api/coach', auth, (req, res) => {
    res.json({ coach: plan(req.user.id, localDate(req.query.today)) });
  });

  return {
    plan,
    /** Current content level (0..3) — used by videos (recommended level) and the voice tutor. */
    difficulty(userId, today) { const ev = evaluate(userId, today); return ev ? ev.a.difficulty : null; },
    /** Max new words per day right now (null = learner's own setting). */
    wordsCap(userId, today) { const ev = evaluate(userId, today, { apply: false }); return ev ? ev.a.wordsCap : null; },
  };
}
