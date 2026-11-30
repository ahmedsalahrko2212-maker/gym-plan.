/**
 * Phase 6 — weekly (every 7 days) and monthly (every 30 days) exams, reports, personalised reviews, stage promotion
 * (the learner moves to the next stage only by passing the monthly exam) and the level & progress page.
 * Everything is graded here; answers never reach the UI before an exam is submitted. Pronunciation is scored by
 * Azure Speech in this process (no score is ever taken from the UI).
 */
import type { DB } from '../db';
import { AppError } from '../store';
import { STAGES, LEVEL_INFO, currentLevel } from '../data/curriculum';
import { WORD_BY_ID } from '../data/wordBank';
import { VIDEOS } from '../data/videos';
import { COURSE_DAYS } from '../data/course';
import type { Level } from '../data/placement';
import { buildExam, buildReview, publicItem, similarity, SKILLS, type Ctx, type Item } from './builder';
import { RECOMMENDATIONS } from './recommendations';
import type {
  Development, ExamAnswer, ExamAnswers, ExamDto, ExamReport, ExamType, ExamsOverview, HistoryRow, ProgressDto, ReviewAnswerResult, ReviewDto,
  Schedule, SectionScore, Skill, StageInfo, TutorPeriod,
} from '../../shared/exams';

export const PASS_OVERALL = 70; // exam passed when overall ≥ 70 % …
export const PASS_SKILL = 60;   // … and every assessed skill ≥ 60 %
export const REVIEW_PASS = 80;  // a personalised review is done at ≥ 80 %
const PERIOD: Record<ExamType, number> = { weekly: 7, monthly: 30 };

export function addDays(date: string, n: number) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function daysBetween(a: string, b: string) { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000); }
const j = <T>(s: unknown, d: T | null = null): T => (s ? JSON.parse(String(s)) : d) as T;
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

type Speech = { enabled: boolean; recognize(wav: Buffer, o?: { referenceText?: string }): Promise<{ text: string; pronunciation: { pronScore?: number | null; accuracy?: number | null; words?: { word: string; accuracy: number }[] } | null }> };
type ExamRow = { id: number; user_id: number; type: ExamType; status: 'in_progress' | 'completed'; created_date: string; completed_date: string | null; stage_index: number; items: string; answers: string; overall: number | null; passed: number | null; report: string | null; retake_of: number | null };
type ReviewRow = { id: number; user_id: number; exam_id: number; skill: Skill; status: 'pending' | 'done'; items: string; answers: string; score: number | null; created_date: string; completed_date: string | null };
type PathRow = { level: Level; current_stage_index: number; created_at: string };

export function createExams(db: DB, o: { today: () => string; getSpeech: () => Speech }) {
  const q = {
    path: db.prepare('SELECT level, current_stage_index, created_at FROM learning_paths WHERE user_id = ?'),
    name: db.prepare('SELECT name FROM users WHERE id = ?'),
    words: db.prepare('SELECT word_id AS id, wrong_count AS wrong, added_date AS added FROM user_words WHERE user_id = ? ORDER BY added_date DESC'),
    days: db.prepare("SELECT day_no FROM daily_sessions WHERE user_id = ? AND status = 'completed' ORDER BY day_no"),
    videos: db.prepare('SELECT video_id, watched_date, best_score, quiz_total, quiz_date FROM video_progress WHERE user_id = ? AND watched = 1'),
    exams: db.prepare('SELECT * FROM exams WHERE user_id = ? ORDER BY id'),
    exam: db.prepare('SELECT * FROM exams WHERE id = ? AND user_id = ?'),
    insert: db.prepare(`INSERT INTO exams (user_id, type, created_date, stage_index, items, answers, retake_of) VALUES (?, ?, ?, ?, ?, '{}', ?)`),
    saveAnswers: db.prepare('UPDATE exams SET answers = ? WHERE id = ?'),
    finish: db.prepare("UPDATE exams SET status = 'completed', completed_date = ?, overall = ?, passed = ?, report = ? WHERE id = ?"),
    reviews: db.prepare('SELECT * FROM exam_reviews WHERE user_id = ? ORDER BY id'),
    review: db.prepare('SELECT * FROM exam_reviews WHERE id = ? AND user_id = ?'),
    reviewsOf: db.prepare('SELECT * FROM exam_reviews WHERE exam_id = ?'),
    insertReview: db.prepare(`INSERT INTO exam_reviews (user_id, exam_id, skill, items, answers, created_date) VALUES (?, ?, ?, ?, '{}', ?)`),
    saveReview: db.prepare('UPDATE exam_reviews SET answers = ? WHERE id = ?'),
    finishReview: db.prepare('UPDATE exam_reviews SET status = ?, score = ?, completed_date = ? WHERE id = ?'),
    promote: db.prepare('UPDATE learning_paths SET current_stage_index = ? WHERE user_id = ?'),
    markDue: db.prepare('UPDATE user_words SET due_date = ? WHERE user_id = ? AND word_id = ? AND due_date > ?'),
    tutor: db.prepare("SELECT study_date, duration_ms, report FROM tutor_sessions WHERE user_id = ? AND status = 'ended'"),
    tutorPron: db.prepare(`SELECT t.pron, s.study_date FROM tutor_turns t JOIN tutor_sessions s ON s.id = t.session_id
      WHERE s.user_id = ? AND t.role = 'learner' AND t.pron IS NOT NULL`),
    studyDays: db.prepare('SELECT study_date, minutes FROM study_days WHERE user_id = ? ORDER BY study_date'),
    lessons: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ?'),
    stageDone: db.prepare('SELECT COUNT(*) AS n FROM lesson_completions WHERE user_id = ? AND stage_index = ?'),
    mastered: db.prepare('SELECT COUNT(*) AS n FROM user_words WHERE user_id = ? AND interval_days >= 21'),
    placement: db.prepare('SELECT level, score, max_score, created_at FROM placement_results WHERE user_id = ? ORDER BY id DESC LIMIT 1'),
  };
  const all = <T>(st: { all: (...a: never[]) => unknown[] }, ...a: unknown[]) => (st.all as (...x: unknown[]) => unknown[])(...a) as T[];
  const one = <T>(st: { get: (...a: never[]) => unknown }, ...a: unknown[]) => (st.get as (...x: unknown[]) => unknown)(...a) as T | undefined;

  function requirePath(userId: number): PathRow {
    const p = one<PathRow>(q.path, userId);
    if (!p) throw new AppError('placement_required');
    return p;
  }
  const examsOf = (userId: number) => all<ExamRow>(q.exams, userId);

  function context(userId: number, sinceDate?: string): Ctx {
    return {
      words: all<Ctx['words'][number]>(q.words, userId),
      completedDays: all<{ day_no: number }>(q.days, userId).map((r) => r.day_no),
      watchedVideos: all<{ video_id: string }>(q.videos, userId).map((r) => r.video_id),
      firstName: (one<{ name: string }>(q.name, userId)?.name || 'Sam').split(' ')[0],
      sinceDate,
    };
  }

  // ---------------- schedule ----------------
  function scheduleFor(userId: number, type: ExamType, today: string): Schedule {
    const p = requirePath(userId);
    const list = examsOf(userId).filter((e) => e.type === type);
    const inProgress = list.find((e) => e.status === 'in_progress');
    if (inProgress) return { status: 'in_progress', examId: inProgress.id };
    const last = list.filter((e) => !e.retake_of).at(-1);
    const dueDate = addDays(last ? last.created_date : p.created_at.slice(0, 10), PERIOD[type]);
    const lastCompleted = list.filter((e) => e.status === 'completed').at(-1);
    const base = { dueDate, daysLeft: Math.max(0, daysBetween(today, dueDate)), lastExamId: lastCompleted?.id ?? null, lastScore: lastCompleted?.overall ?? null, lastPassed: lastCompleted ? Boolean(lastCompleted.passed) : null };
    // a failed exam can be retaken once its personalised reviews are done (before the next one is due)
    if (lastCompleted && !lastCompleted.passed && today < dueDate) {
      const pending = all<ReviewRow>(q.reviewsOf, lastCompleted.id).filter((r) => r.status !== 'done');
      const root = lastCompleted.retake_of || lastCompleted.id;
      const alreadyRetaken = list.some((e) => e.retake_of === root && e.id > lastCompleted.id);
      if (pending.length) return { ...base, status: 'review_required', pendingReviews: pending.length };
      if (!alreadyRetaken) return { ...base, status: 'retake_available', retakeOf: root };
    }
    return { ...base, status: today >= dueDate ? 'available' : 'locked' };
  }

  function stageDto(p: Pick<PathRow, 'level' | 'current_stage_index'>): StageInfo {
    const s = STAGES[p.current_stage_index];
    const next = STAGES[p.current_stage_index + 1];
    return { index: p.current_stage_index, cefr: s.cefr, title: s.title, next: next ? { cefr: next.cefr, title: next.title } : null, level: LEVEL_INFO[currentLevel(p.level, p.current_stage_index)] };
  }

  function historyRow(e: ExamRow): HistoryRow {
    const r = j<ExamReport | null>(e.report);
    return { id: e.id, type: e.type, date: e.completed_date || e.created_date, overall: e.overall, passed: e.passed == null ? null : Boolean(e.passed), retake: Boolean(e.retake_of), sections: r?.sections.map((s) => ({ skill: s.skill, score: s.score, assessed: s.assessed })) ?? null };
  }

  // ---------------- grading ----------------
  type Per = { idx: number; skill: Skill; correct: boolean; score?: number | null; skipped?: boolean; choice?: number | null };
  function grade(items: Item[], answers: ExamAnswers) {
    const per: Per[] = items.map((it) => {
      const a = answers[it.idx];
      if (it.kind === 'speak') return { idx: it.idx, skill: it.skill, score: a?.score ?? null, skipped: !a || Boolean(a.skipped), correct: (a?.score ?? 0) >= 70 };
      return { idx: it.idx, skill: it.skill, correct: a?.choice === it.answer, choice: a?.choice ?? null };
    });
    const sections: SectionScore[] = SKILLS.map((skill) => {
      const xs = per.filter((x) => x.skill === skill);
      if (skill === 'pronunciation') {
        const scored = xs.filter((x) => !x.skipped && x.score != null);
        return { skill, total: xs.length, correct: scored.filter((x) => x.correct).length, assessed: scored.length > 0, score: scored.length ? avg(scored.map((x) => x.score!)) : null };
      }
      const correct = xs.filter((x) => x.correct).length;
      return { skill, total: xs.length, correct, assessed: xs.length > 0, score: xs.length ? Math.round((correct / xs.length) * 100) : null };
    }).map((s) => ({ ...s, status: !s.assessed ? 'not_assessed' : s.score! >= 80 ? 'strong' : s.score! >= PASS_SKILL ? 'ok' : 'weak' }) as SectionScore);
    const assessed = sections.filter((s) => s.assessed);
    const overall = avg(assessed.map((s) => s.score!)) ?? 0;
    const passed = overall >= PASS_OVERALL && assessed.every((s) => s.score! >= PASS_SKILL);
    return { per, sections, overall, passed };
  }

  function lessonsToRedo(items: Item[], per: Per[]) {
    const out = new Map<string, ExamReport['lessonsToRedo'][number]>();
    for (const x of per) {
      if (x.correct) continue;
      const src = items[x.idx].source;
      if (src?.type === 'day') out.set(`day-${src.day}`, { type: 'day', day: src.day, skill: x.skill });
      if (src?.type === 'video') out.set(`video-${src.id}`, { type: 'video', id: src.id, title: src.title, skill: x.skill });
    }
    const missed = [...new Set(per.filter((x) => !x.correct && items[x.idx].source?.type === 'word').map((x) => (items[x.idx].source as { id: string }).id))];
    return { lessons: [...out.values()], missedWords: missed.map((id) => ({ id, en: WORD_BY_ID.get(id)?.en ?? id, ar: WORD_BY_ID.get(id)?.ar ?? '' })) };
  }

  /** Month-over-month development of listening, conversation and pronunciation, from exams + everyday activity. */
  function development(userId: number, examId: number, today: string): Development {
    const from = addDays(today, -30); const prevFrom = addDays(today, -60); const tomorrow = addDays(today, 1);
    const inRange = (d: string | null, a: string, b: string) => Boolean(d && d >= a && d < b);
    const done = examsOf(userId).filter((e) => e.status === 'completed' && e.id !== examId);
    const skillAvg = (skill: Skill, a: string, b: string, type?: ExamType) => avg(done.filter((e) => inRange(e.completed_date, a, b) && (!type || e.type === type))
      .flatMap((e) => (j<ExamReport | null>(e.report)?.sections || []).filter((s) => s.skill === skill && s.assessed).map((s) => s.score!)));
    const vids = all<{ watched_date: string | null; best_score: number | null; quiz_total: number | null; quiz_date: string | null }>(q.videos, userId);
    const vq = (a: string, b: string) => avg(vids.filter((v) => inRange(v.quiz_date, a, b) && v.quiz_total).map((v) => Math.round(((v.best_score ?? 0) / v.quiz_total!) * 100)));
    const tutor = all<{ study_date: string; duration_ms: number; report: string | null }>(q.tutor, userId);
    const conv = (a: string, b: string): TutorPeriod => {
      const s = tutor.filter((x) => inRange(x.study_date, a, b));
      const reps = s.map((x) => j<{ stats?: { sentences: number; corrections: number } } | null>(x.report)?.stats).filter(Boolean) as { sentences: number; corrections: number }[];
      const sentences = reps.reduce((n, r) => n + r.sentences, 0);
      const corrections = reps.reduce((n, r) => n + r.corrections, 0);
      return { sessions: s.length, minutes: Math.round(s.reduce((n, x) => n + x.duration_ms, 0) / 60000), sentences, correctionsPer10: sentences ? Math.round((corrections / sentences) * 100) / 10 : null };
    };
    const prons = all<{ pron: string; study_date: string }>(q.tutorPron, userId);
    const pron = (a: string, b: string) => avg(prons.filter((r) => inRange(r.study_date, a, b)).map((r) => j<{ pronScore?: number } | null>(r.pron)?.pronScore).filter((x): x is number => typeof x === 'number'));
    return {
      listening: { examNow: null, weeklyAvg: skillAvg('listening', from, tomorrow, 'weekly'), examBefore: skillAvg('listening', prevFrom, from), videoQuizNow: vq(from, tomorrow), videoQuizBefore: vq(prevFrom, from), videosWatchedNow: vids.filter((v) => inRange(v.watched_date, from, tomorrow)).length },
      conversation: { examNow: null, weeklyAvg: skillAvg('conversation', from, tomorrow, 'weekly'), examBefore: skillAvg('conversation', prevFrom, from), tutorNow: conv(from, tomorrow), tutorBefore: conv(prevFrom, from) },
      pronunciation: { examNow: null, weeklyAvg: skillAvg('pronunciation', from, tomorrow, 'weekly'), examBefore: skillAvg('pronunciation', prevFrom, from), tutorNow: pron(from, tomorrow), tutorBefore: pron(prevFrom, from) },
    };
  }

  const speechMode = () => (o.getSpeech().enabled ? 'azure' : 'local') as 'azure' | 'local';
  async function scoreSpeech(wav: unknown, ref: string) {
    const sp = o.getSpeech();
    if (!sp.enabled) throw new AppError('speech_not_configured');
    const buf = wav instanceof Uint8Array ? Buffer.from(wav) : null;
    if (!buf || buf.length < 1000 || buf.length > 4_000_000 || buf.subarray(0, 4).toString() !== 'RIFF') throw new AppError('invalid_audio');
    let r;
    try { r = await sp.recognize(buf, { referenceText: ref }); } catch (e) { throw new AppError((e as { code?: string }).code === 'speech_auth' ? 'speech_auth' : 'speech_failed'); }
    const score = r.pronunciation?.pronScore ?? r.pronunciation?.accuracy ?? (r.text ? similarity(r.text, ref) : 0);
    return { transcript: r.text, score: Math.round(score), words: (r.pronunciation?.words || []).map((w) => ({ word: w.word, accuracy: Math.round(w.accuracy) })) };
  }

  // ---------------- API ----------------
  function overview(userId: number): ExamsOverview {
    const today = o.today();
    const p = requirePath(userId);
    return {
      today, stage: stageDto(p),
      weekly: scheduleFor(userId, 'weekly', today), monthly: scheduleFor(userId, 'monthly', today),
      passRules: { overall: PASS_OVERALL, skill: PASS_SKILL, review: REVIEW_PASS },
      reviews: all<ReviewRow>(q.reviews, userId).filter((r) => r.status !== 'done').map((r) => ({ id: r.id, examId: r.exam_id, skill: r.skill, count: j<Item[]>(r.items).length, createdDate: r.created_date })),
      history: examsOf(userId).filter((e) => e.status === 'completed').map(historyRow).reverse(),
    };
  }

  function start(userId: number, type: unknown): { examId: number } {
    const today = o.today();
    if (type !== 'weekly' && type !== 'monthly') throw new AppError('invalid_exam_type');
    const sch = scheduleFor(userId, type, today);
    if (sch.status === 'in_progress') return { examId: sch.examId! };
    if (sch.status === 'locked') throw new AppError('exam_not_due');
    if (sch.status === 'review_required') throw new AppError('review_required');
    const p = requirePath(userId);
    const seed = `${userId}-${type}-${today}-${examsOf(userId).length}`;
    const items = buildExam(type, context(userId, addDays(today, -PERIOD[type])), seed);
    const r = q.insert.run(userId, type, today, p.current_stage_index, JSON.stringify(items), sch.status === 'retake_available' ? sch.retakeOf! : null);
    return { examId: Number(r.lastInsertRowid) };
  }

  function getExam(userId: number, id: unknown): ExamRow {
    const e = Number.isInteger(id) ? one<ExamRow>(q.exam, id, userId) : undefined;
    if (!e) throw new AppError('exam_not_found');
    return e;
  }
  function openExam(userId: number, id: unknown) {
    const e = getExam(userId, id);
    if (e.status !== 'in_progress') throw new AppError('exam_completed');
    return e;
  }
  function itemOf(e: { items: string }, idx: unknown): Item {
    const it = Number.isInteger(idx) ? j<Item[]>(e.items)[idx as number] : undefined;
    if (!it) throw new AppError('item_not_found');
    return it;
  }

  function get(userId: number, id: unknown): ExamDto {
    const e = getExam(userId, id);
    const done = e.status === 'completed';
    return {
      id: e.id, type: e.type, status: e.status, createdDate: e.created_date, completedDate: e.completed_date, retake: Boolean(e.retake_of),
      items: j<Item[]>(e.items).map((it) => (done ? { ...publicItem(it), answer: it.answer, source: it.source } : publicItem(it))),
      answers: j<ExamAnswers>(e.answers, {}), report: j<ExamReport | null>(e.report), speech: speechMode(),
    };
  }

  /** Save one answer as you go (choice, or skipping a speaking item), so an exam can be resumed after closing the program. */
  function answer(userId: number, id: unknown, idx: unknown, a: unknown): { saved: ExamAnswer; answered: number; total: number } {
    const e = openExam(userId, id);
    const it = itemOf(e, idx);
    const answers = j<ExamAnswers>(e.answers, {});
    const input = (a ?? {}) as { choice?: unknown; skip?: unknown };
    if (it.kind === 'speak') {
      if (input.skip !== true) throw new AppError('invalid_answer');
      answers[it.idx] = { skipped: true, score: null, method: 'skipped' };
    } else {
      const c = input.choice;
      if (!Number.isInteger(c) || (c as number) < 0 || (c as number) >= it.options!.length) throw new AppError('invalid_answer');
      answers[it.idx] = { choice: c as number };
    }
    q.saveAnswers.run(JSON.stringify(answers), e.id);
    return { saved: answers[it.idx], answered: Object.keys(answers).length, total: j<Item[]>(e.items).length };
  }

  /** Pronunciation item: the recording is scored by Azure against the target sentence. */
  async function speak(userId: number, id: unknown, idx: unknown, wav: unknown): Promise<{ saved: ExamAnswer }> {
    const e = openExam(userId, id);
    const it = itemOf(e, idx);
    if (it.kind !== 'speak') throw new AppError('invalid_answer');
    const r = await scoreSpeech(wav, it.ref!);
    const fresh = openExam(userId, id); // answers may have changed while Azure was working
    const answers = j<ExamAnswers>(fresh.answers, {});
    answers[it.idx] = { transcript: r.transcript, score: r.score, method: 'azure', words: r.words };
    q.saveAnswers.run(JSON.stringify(answers), e.id);
    return { saved: answers[it.idx] };
  }

  function submit(userId: number, id: unknown): { report: ExamReport } {
    const today = o.today();
    const e = openExam(userId, id);
    const items = j<Item[]>(e.items);
    const answers = j<ExamAnswers>(e.answers, {});
    if (items.some((it) => !answers[it.idx])) throw new AppError('answer_all_questions');

    db.exec('BEGIN');
    try {
      const g = grade(items, answers);
      const redo = lessonsToRedo(items, g.per);
      for (const w of redo.missedWords) q.markDue.run(today, userId, w.id, today); // missed words come back in today's word review
      const weaknesses = g.sections.filter((s) => s.status === 'weak').map((s) => s.skill);
      const report: ExamReport = {
        type: e.type, overall: g.overall, passed: g.passed, rules: { overall: PASS_OVERALL, skill: PASS_SKILL },
        sections: g.sections, strengths: g.sections.filter((s) => s.status === 'strong').map((s) => s.skill), weaknesses,
        needsWork: g.sections.filter((s) => s.status === 'ok').map((s) => s.skill),
        notAssessed: g.sections.filter((s) => !s.assessed).map((s) => s.skill),
        recommendations: g.sections.filter((s) => s.assessed && s.score! < 80).map((s) => ({ skill: s.skill, status: s.status, ...RECOMMENDATIONS[s.skill] })),
        lessonsToRedo: redo.lessons, missedWords: redo.missedWords, reviews: [],
      };
      // personalised review for every failed skill
      const ctx = context(userId, addDays(today, -PERIOD[e.type]));
      for (const skill of weaknesses) {
        const missed = g.per.filter((x) => x.skill === skill && !x.correct).map((x) => items[x.idx]);
        const rItems = buildReview(skill, missed, ctx, `${e.id}-${skill}`);
        const r = q.insertReview.run(userId, e.id, skill, JSON.stringify(rItems), today);
        report.reviews.push({ id: Number(r.lastInsertRowid), skill, count: rItems.length });
      }
      // monthly: compare with last month, development, and the stage decision
      if (e.type === 'monthly') {
        const prev = examsOf(userId).filter((x) => x.type === 'monthly' && x.status === 'completed' && x.id !== e.id).at(-1);
        const prevSections = prev ? j<ExamReport>(prev.report).sections : null;
        report.comparison = {
          previous: prev ? { id: prev.id, date: prev.completed_date!, overall: prev.overall! } : null,
          overallDelta: prev ? g.overall - prev.overall! : null,
          skills: g.sections.map((s) => {
            const ps = prevSections?.find((x) => x.skill === s.skill);
            return { skill: s.skill, now: s.score, before: ps?.assessed ? ps.score : null, delta: s.assessed && ps?.assessed ? s.score! - ps.score! : null };
          }),
        };
        const dev = development(userId, e.id, today);
        dev.listening.examNow = g.sections.find((s) => s.skill === 'listening')!.score;
        dev.conversation.examNow = g.sections.find((s) => s.skill === 'conversation')!.score;
        dev.pronunciation.examNow = g.sections.find((s) => s.skill === 'pronunciation')!.score;
        report.development = dev;
        const p = requirePath(userId);
        if (g.passed && p.current_stage_index < STAGES.length - 1) {
          q.promote.run(p.current_stage_index + 1, userId);
          report.promotion = { from: stageDto(p), to: stageDto({ ...p, current_stage_index: p.current_stage_index + 1 }) };
        } else {
          report.promotion = null;
          report.notReadyBecause = g.passed ? [] : [...(g.overall < PASS_OVERALL ? ['overall'] : []), ...weaknesses];
        }
      }
      q.finish.run(today, g.overall, g.passed ? 1 : 0, JSON.stringify(report), e.id);
      db.exec('COMMIT');
      return { report };
    } catch (err) { db.exec('ROLLBACK'); throw err; }
  }

  // ---------------- personalised reviews ----------------
  function getReviewRow(userId: number, id: unknown): ReviewRow {
    const r = Number.isInteger(id) ? one<ReviewRow>(q.review, id, userId) : undefined;
    if (!r) throw new AppError('review_not_found');
    return r;
  }
  function review(userId: number, id: unknown): ReviewDto {
    const r = getReviewRow(userId, id);
    const items = j<Item[]>(r.items);
    return {
      id: r.id, examId: r.exam_id, skill: r.skill, status: r.status, score: r.score,
      items: items.map((it) => (r.status === 'done' ? { ...publicItem(it), answer: it.answer } : publicItem(it))),
      answers: j(r.answers, {}), recommendation: RECOMMENDATIONS[r.skill], speech: speechMode(),
    };
  }
  function saveReviewAnswer(r: ReviewRow, idx: number, a: ReviewDto['answers'][string]) {
    const answers = j<ReviewDto['answers']>(getReviewRow(r.user_id, r.id).answers, {});
    answers[idx] = a;
    q.saveReview.run(JSON.stringify(answers), r.id);
  }
  /** Reviews give immediate feedback (unlike exams). */
  function reviewAnswer(userId: number, id: unknown, idx: unknown, a: unknown): ReviewAnswerResult {
    const r = getReviewRow(userId, id);
    if (r.status === 'done') throw new AppError('review_done');
    const it = itemOf(r, idx);
    const c = (a as { choice?: unknown } | null)?.choice;
    if (it.kind === 'speak' || !Number.isInteger(c) || (c as number) < 0 || (c as number) >= it.options!.length) throw new AppError('invalid_answer');
    const correct = c === it.answer;
    saveReviewAnswer(r, it.idx, { choice: c as number, correct });
    return { correct, answer: it.answer! };
  }
  async function reviewSpeak(userId: number, id: unknown, idx: unknown, wav: unknown): Promise<ReviewAnswerResult> {
    const r = getReviewRow(userId, id);
    if (r.status === 'done') throw new AppError('review_done');
    const it = itemOf(r, idx);
    if (it.kind !== 'speak') throw new AppError('invalid_answer');
    const s = await scoreSpeech(wav, it.ref!);
    const correct = s.score >= 70;
    saveReviewAnswer(r, it.idx, { score: s.score, transcript: s.transcript, correct });
    return { correct, answer: null, score: s.score, transcript: s.transcript };
  }
  function reviewFinish(userId: number, id: unknown): { score: number; done: boolean; required: number } {
    const r = getReviewRow(userId, id);
    if (r.status === 'done') return { score: r.score ?? 100, done: true, required: REVIEW_PASS };
    const items = j<Item[]>(r.items);
    const answers = j<ReviewDto['answers']>(r.answers, {});
    // speaking items can't be answered without Azure: they are left out of the score then
    const scored = items.filter((it) => !(it.kind === 'speak' && !answers[it.idx] && !o.getSpeech().enabled));
    if (scored.some((it) => !answers[it.idx])) throw new AppError('answer_all_questions');
    const score = scored.length ? Math.round((scored.filter((it) => answers[it.idx].correct).length / scored.length) * 100) : 100;
    const done = score >= REVIEW_PASS;
    // not good enough yet: answers are cleared so the review can be tried again
    q.finishReview.run(done ? 'done' : 'pending', score, done ? o.today() : null, r.id);
    if (!done) q.saveReview.run('{}', r.id);
    return { score, done, required: REVIEW_PASS };
  }

  // ---------------- level & progress ----------------
  function progress(userId: number): ProgressDto {
    const today = o.today();
    const p = requirePath(userId);
    const days = all<{ study_date: string; minutes: number }>(q.studyDays, userId);
    const byDate = new Map(days.map((d) => [d.study_date, d.minutes]));
    let streak = 0; let cursor = byDate.has(today) ? today : addDays(today, -1);
    while (byDate.has(cursor)) { streak++; cursor = addDays(cursor, -1); }
    let best = 0; let run = 0; let prev = '';
    for (const d of days) { run = prev && addDays(prev, 1) === d.study_date ? run + 1 : 1; best = Math.max(best, run); prev = d.study_date; }
    const vids = all<{ best_score: number | null }>(q.videos, userId);
    const tutor = all<{ duration_ms: number }>(q.tutor, userId);
    const done = examsOf(userId).filter((e) => e.status === 'completed');
    const history = done.map(historyRow);
    const skills = SKILLS.map((skill) => {
      for (const h of [...history].reverse()) { const s = h.sections?.find((x) => x.skill === skill && x.assessed); if (s) return { skill, score: s.score, from: 'exam' as const }; }
      return { skill, score: null, from: null };
    });
    const idx = p.current_stage_index;
    const before = STAGES.slice(0, idx).reduce((n, s) => n + s.lessons, 0);
    const doneInStage = Math.min(STAGES[idx].lessons, Number(one<{ n: number }>(q.stageDone, userId, idx)!.n));
    const totalLessons = STAGES.reduce((n, s) => n + s.lessons, 0);
    const pl = one<{ level: Level; score: number; max_score: number; created_at: string }>(q.placement, userId);
    return {
      today, stage: stageDto(p), stageProgress: { done: doneInStage, total: STAGES[idx].lessons },
      progressPercent: Math.min(100, Math.round(((before + doneInStage) / totalLessons) * 1000) / 10),
      totals: {
        studyMinutes: days.reduce((n, d) => n + d.minutes, 0), studyDays: days.length, streak, bestStreak: best,
        lessons: Number(one<{ n: number }>(q.lessons, userId)!.n), courseDays: COURSE_DAYS,
        words: all(q.words, userId).length, mastered: Number(one<{ n: number }>(q.mastered, userId)!.n),
        videos: vids.filter((v) => v.best_score != null).length, videosTotal: VIDEOS.length,
        tutorSessions: tutor.length, tutorMinutes: Math.round(tutor.reduce((n, t) => n + t.duration_ms, 0) / 60000),
        exams: done.length, passed: done.filter((e) => e.passed).length,
      },
      days: Array.from({ length: 30 }, (_, i) => { const date = addDays(today, i - 29); return { date, minutes: byDate.get(date) ?? 0 }; }),
      skills, history,
      placement: pl ? { level: pl.level, cefr: LEVEL_INFO[pl.level].cefr, percent: Math.round((pl.score / pl.max_score) * 100), date: pl.created_at.slice(0, 10) } : null,
      passRules: { overall: PASS_OVERALL, skill: PASS_SKILL },
    };
  }

  return {
    overview, start, get, answer, speak, submit, review, reviewAnswer, reviewSpeak, reviewFinish, progress,
    summary(userId: number) {
      if (!one(q.path, userId)) return null;
      const today = o.today();
      return { weekly: scheduleFor(userId, 'weekly', today), monthly: scheduleFor(userId, 'monthly', today), pendingReviews: all<ReviewRow>(q.reviews, userId).filter((r) => r.status !== 'done').length };
    },
  };
}
export type Exams = ReturnType<typeof createExams>;
