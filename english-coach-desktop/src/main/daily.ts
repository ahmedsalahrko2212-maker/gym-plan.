/**
 * Phase 2 — the daily 60-minute lesson (6 activities: listening 10, vocabulary 10, video 10, conversation 20, review 5, quiz 5).
 *
 * Timers live in the database so progress survives closing the program:
 *  - start  → running_since = now          - pause → elapsed += now - running_since
 *  - the open window sends a heartbeat every few seconds; if it stops (program closed, computer asleep)
 *    the timer stops counting `graceMs` after the last heartbeat.
 * An activity is done only when its timer reached the full time AND its task is finished; activities go in order;
 * the lesson can be completed only when all six are done; one new lesson per calendar day.
 */
import type { DB } from './db';
import { AppError } from './store';
import { ACTIVITIES, COURSE_DAYS, getDay, publicDay, reviewItems } from './data/course';
import type { ActivityKey, ActivityState, CourseOverview, Drafts, LessonState, PublicDay } from '../shared/course';

const KEYS = ACTIVITIES.map((a) => a.key);
const MAX_DRAFT = 20_000;

type Row = { activity_key: ActivityKey; elapsed_ms: number; running_since: number | null; last_beat: number | null; task_done: number; result: string | null };

export interface DailyOptions {
  now: () => number;              // ms epoch (tests move it)
  today: () => string;            // learner's local date
  timeScale?: number;             // tests only: 0.001 → a 60-minute lesson lasts 3.6 s
  graceMs?: number;
  hasPath: (userId: number) => boolean;
  onLessonComplete: (userId: number, dayNo: number, today: string, minutes: number, words: string[]) => void;
  /** Answers of the lesson's review activity also feed spaced repetition (phase 3). */
  onReviewAnswers?: (userId: number, pairs: [string, boolean][]) => void;
}

export function createDaily(db: DB, o: DailyOptions) {
  const scale = o.timeScale ?? 1;
  const graceMs = o.graceMs ?? 30_000;
  const requiredMs = (key: ActivityKey) => Math.max(1000, Math.round(ACTIVITIES.find((a) => a.key === key)!.minutes * 60_000 * scale));
  const totalMs = KEYS.reduce((n, k) => n + requiredMs(k), 0);

  const q = {
    sessions: db.prepare('SELECT * FROM daily_sessions WHERE user_id = ? ORDER BY day_no'),
    session: db.prepare('SELECT * FROM daily_sessions WHERE user_id = ? AND day_no = ?'),
    rows: db.prepare('SELECT * FROM daily_activities WHERE user_id = ? AND day_no = ?'),
    insertSession: db.prepare('INSERT INTO daily_sessions (user_id, day_no, started_at) VALUES (?, ?, ?)'),
    insertRow: db.prepare('INSERT OR IGNORE INTO daily_activities (user_id, day_no, activity_key) VALUES (?, ?, ?)'),
    saveTimer: db.prepare('UPDATE daily_activities SET elapsed_ms = ?, running_since = ?, last_beat = ? WHERE user_id = ? AND day_no = ? AND activity_key = ?'),
    saveTask: db.prepare('UPDATE daily_activities SET task_done = 1, result = ? WHERE user_id = ? AND day_no = ? AND activity_key = ?'),
    complete: db.prepare("UPDATE daily_sessions SET status = 'completed', completed_at = ?, study_date = ? WHERE user_id = ? AND day_no = ?"),
    drafts: db.prepare('SELECT activity_key, data FROM daily_drafts WHERE user_id = ? AND day_no = ?'),
    saveDraft: db.prepare(`INSERT INTO daily_drafts (user_id, day_no, activity_key, data) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, day_no, activity_key) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`),
    clearDrafts: db.prepare('DELETE FROM daily_drafts WHERE user_id = ? AND day_no = ?'),
  };
  const tx = <T>(fn: () => T): T => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // ---------- timer core ----------
  function checkpoint(userId: number, dayNo: number, row: Row, now: number): Row {
    if (row.running_since == null) return row;
    const req = requiredMs(row.activity_key);
    const beat = row.last_beat ?? row.running_since;
    const end = Math.min(now, beat + graceMs);
    const elapsed = Math.min(req, row.elapsed_ms + Math.max(0, end - row.running_since));
    const alive = now <= beat + graceMs && elapsed < req;
    const next: Row = { ...row, elapsed_ms: elapsed, running_since: alive ? now : null, last_beat: alive ? row.last_beat : null };
    q.saveTimer.run(next.elapsed_ms, next.running_since, next.last_beat, userId, dayNo, row.activity_key);
    return next;
  }
  function loadRows(userId: number, dayNo: number, now: number): Partial<Record<ActivityKey, Row>> {
    const map = Object.fromEntries((q.rows.all(userId, dayNo) as Row[]).map((r) => [r.activity_key, r])) as Partial<Record<ActivityKey, Row>>;
    for (const k of KEYS) if (map[k]) map[k] = checkpoint(userId, dayNo, map[k]!, now);
    return map;
  }
  const isDone = (row: Row | undefined, key: ActivityKey) => Boolean(row && row.task_done && row.elapsed_ms >= requiredMs(key));

  // ---------- access ----------
  type S = { day_no: number; status: string; completed_at: number | null; study_date: string | null };
  function access(userId: number, dayNo: number, today: string) {
    if (!Number.isInteger(dayNo) || dayNo < 1 || dayNo > COURSE_DAYS) throw new AppError('day_not_found');
    const sessions = q.sessions.all(userId) as S[];
    const completed = sessions.filter((s) => s.status === 'completed');
    const last = [...completed].sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0))[0];
    if (completed.some((s) => s.day_no === dayNo)) return 'completed' as const;
    if (dayNo === completed.length + 1) {
      if (last && last.study_date === today) return 'tomorrow' as const; // one lesson per day
      return sessions.some((s) => s.day_no === dayNo) ? 'in_progress' as const : 'available' as const;
    }
    return 'locked' as const;
  }

  function state(userId: number, dayNo: number): LessonState {
    const now = o.now();
    const status = access(userId, dayNo, o.today());
    const rows = loadRows(userId, dayNo, now);
    let firstOpen: ActivityKey | null = null;
    let progress = 0;
    const activities: ActivityState[] = ACTIVITIES.map((a) => {
      const r = rows[a.key];
      const req = requiredMs(a.key);
      const elapsed = status === 'completed' ? req : r?.elapsed_ms ?? 0;
      const taskDone = status === 'completed' || Boolean(r?.task_done);
      const done = status === 'completed' || isDone(r, a.key);
      if (!done && firstOpen === null) firstOpen = a.key;
      progress += done ? req : req * (0.8 * Math.min(1, elapsed / req) + 0.2 * (taskDone ? 1 : 0));
      return {
        key: a.key, title: a.title, icon: a.icon, minutes: a.minutes, requiredMs: req, elapsedMs: elapsed, remainingMs: Math.max(0, req - elapsed),
        running: status !== 'completed' && r?.running_since != null, started: elapsed > 0 || r?.running_since != null,
        taskDone, done, result: r?.result ? JSON.parse(r.result) : null,
      };
    });
    const allDone = activities.every((a) => a.done);
    return {
      day: dayNo, status, now, activities, currentKey: firstOpen, allDone,
      percent: status === 'completed' || allDone ? 100 : Math.min(99, Math.floor((progress / totalMs) * 100)),
      remainingMs: activities.reduce((n, a) => n + a.remainingMs, 0), totalMs,
    };
  }

  function requireOpen(userId: number, dayNo: number) {
    if (!o.hasPath(userId)) throw new AppError('placement_required');
    const st = access(userId, dayNo, o.today());
    if (st === 'locked') throw new AppError('day_locked');
    if (st === 'tomorrow') throw new AppError('come_back_tomorrow');
    if (st === 'completed') throw new AppError('day_already_completed');
  }
  function ensureSession(userId: number, dayNo: number, now: number) {
    if (!q.session.get(userId, dayNo)) tx(() => { q.insertSession.run(userId, dayNo, now); for (const k of KEYS) q.insertRow.run(userId, dayNo, k); });
  }
  const checkKey = (key: unknown): ActivityKey => { if (!KEYS.includes(key as ActivityKey)) throw new AppError('activity_not_found'); return key as ActivityKey; };
  function assertReachable(rows: Partial<Record<ActivityKey, Row>>, key: ActivityKey) {
    for (const k of KEYS) { if (k === key) return; if (!isDone(rows[k], k)) throw new AppError('previous_activity_not_done'); }
  }

  // ---------- task validation (answers are checked here, never trusted from the UI) ----------
  const isIdxList = (arr: unknown, lens: number[]): arr is number[] => Array.isArray(arr) && arr.length === lens.length
    && arr.every((v, i) => Number.isInteger(v) && v >= 0 && v < lens[i]);
  const scoreOf = (answers: number[], keyed: { answer: number }[]) => answers.reduce((n, v, i) => n + (v === keyed[i].answer ? 1 : 0), 0);

  function validateTask(userId: number, dayNo: number, key: ActivityKey, result: unknown) {
    const d = getDay(dayNo)!;
    const r = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
    switch (key) {
      case 'listening': {
        const qs = d.listening.questions;
        if (!isIdxList(r.answers, qs.map((x) => x.options.length))) throw new AppError('task_incomplete');
        return { score: scoreOf(r.answers, qs), total: qs.length };
      }
      case 'vocabulary': {
        const seen = new Set(Array.isArray(r.seen) ? r.seen : []);
        if (!d.vocabulary.every((w) => seen.has(w.en))) throw new AppError('task_incomplete');
        return { words: d.vocabulary.length };
      }
      case 'video': {
        const tr = d.video.translate;
        if (r.watched !== true || !isIdxList(r.answers, tr.map((x) => x.options.length))) throw new AppError('task_incomplete');
        return { score: scoreOf(r.answers, tr), total: tr.length };
      }
      case 'conversation': {
        const c = d.conversation;
        if (r.turns !== c.turns.length || r.repeats !== c.repeat.length) throw new AppError('task_incomplete');
        return { turns: c.turns.length, repeats: c.repeat.length, recorded: Number.isInteger(r.recorded) ? Math.min(r.recorded as number, c.repeat.length) : 0 };
      }
      case 'review': {
        const items = reviewItems(dayNo);
        if (!isIdxList(r.answers, items.map((x) => x.options.length))) throw new AppError('task_incomplete');
        const answers = r.answers;
        o.onReviewAnswers?.(userId, items.map((x, i) => [x.en, answers[i] === x.answer]));
        return { score: scoreOf(r.answers, items), total: items.length };
      }
      case 'quiz': {
        const qs = d.quiz;
        if (!isIdxList(r.answers, qs.map((x) => x.options.length))) throw new AppError('task_incomplete');
        return { score: scoreOf(r.answers, qs), total: qs.length, correct: qs.map((x) => x.answer), answers: r.answers };
      }
      default: throw new AppError('activity_not_found');
    }
  }

  // ---------- API ----------
  function overview(userId: number): CourseOverview {
    if (!o.hasPath(userId)) throw new AppError('placement_required');
    const today = o.today();
    const days: CourseOverview['days'] = [];
    let current: number | null = null;
    for (let n = 1; n <= COURSE_DAYS; n++) {
      const status = access(userId, n, today);
      const d = getDay(n)!;
      const percent = status === 'completed' ? 100 : status === 'in_progress' ? state(userId, n).percent : 0;
      if (current === null && ['available', 'in_progress', 'tomorrow'].includes(status)) current = n;
      days.push({ day: n, title: d.title, goal: d.goal, status, percent });
    }
    const completedDays = days.filter((d) => d.status === 'completed').length;
    return { courseDays: COURSE_DAYS, completedDays, finished: completedDays === COURSE_DAYS, currentDay: current, days, activities: ACTIVITIES.map((a) => ({ key: a.key, title: a.title, minutes: a.minutes })) };
  }

  function open(userId: number, dayNo: number): { content: PublicDay; state: LessonState; drafts: Drafts } {
    if (!o.hasPath(userId)) throw new AppError('placement_required');
    const st = access(userId, dayNo, o.today());
    if (st === 'locked') throw new AppError('day_locked');
    if (st === 'tomorrow') throw new AppError('come_back_tomorrow');
    const drafts: Drafts = {};
    for (const r of q.drafts.all(userId, dayNo) as { activity_key: ActivityKey; data: string }[]) drafts[r.activity_key] = JSON.parse(r.data);
    return { content: publicDay(dayNo)!, state: state(userId, dayNo), drafts };
  }

  function start(userId: number, dayNo: number, keyIn: unknown): LessonState {
    const key = checkKey(keyIn);
    requireOpen(userId, dayNo);
    const now = o.now();
    ensureSession(userId, dayNo, now);
    const rows = loadRows(userId, dayNo, now);
    assertReachable(rows, key);
    tx(() => {
      for (const k of KEYS) if (k !== key && rows[k]!.running_since != null) q.saveTimer.run(rows[k]!.elapsed_ms, null, null, userId, dayNo, k); // one timer at a time
      const r = rows[key]!;
      if (r.elapsed_ms < requiredMs(key) && r.running_since == null) q.saveTimer.run(r.elapsed_ms, now, now, userId, dayNo, key);
    });
    return state(userId, dayNo);
  }

  function pause(userId: number, dayNo: number, keyIn: unknown): LessonState {
    const key = checkKey(keyIn);
    requireOpen(userId, dayNo);
    const row = loadRows(userId, dayNo, o.now())[key];
    if (row && row.running_since != null) q.saveTimer.run(row.elapsed_ms, null, null, userId, dayNo, key);
    return state(userId, dayNo);
  }

  /** Pause whatever runs for this user (window closing / logging out / leaving the lesson). */
  function pauseAll(userId: number) {
    const now = o.now();
    for (const s of q.sessions.all(userId) as S[]) {
      if (s.status !== 'in_progress') continue;
      const rows = loadRows(userId, s.day_no, now);
      for (const k of KEYS) if (rows[k]?.running_since != null) q.saveTimer.run(rows[k]!.elapsed_ms, null, null, userId, s.day_no, k);
    }
  }

  function heartbeat(userId: number, dayNo: number): LessonState {
    requireOpen(userId, dayNo);
    const now = o.now();
    const rows = loadRows(userId, dayNo, now);
    for (const k of KEYS) { const r = rows[k]; if (r && r.running_since != null) q.saveTimer.run(r.elapsed_ms, r.running_since, now, userId, dayNo, k); }
    return state(userId, dayNo);
  }

  function task(userId: number, dayNo: number, keyIn: unknown, result: unknown) {
    const key = checkKey(keyIn);
    requireOpen(userId, dayNo);
    const rows = loadRows(userId, dayNo, o.now());
    const row = rows[key];
    if (!row || (row.elapsed_ms === 0 && row.running_since == null)) throw new AppError('activity_not_started');
    assertReachable(rows, key);
    if (row.task_done) throw new AppError('task_already_done');
    const res = validateTask(userId, dayNo, key, result);
    q.saveTask.run(JSON.stringify(res), userId, dayNo, key);
    return { result: res, state: state(userId, dayNo) };
  }

  function saveDraft(userId: number, dayNo: number, keyIn: unknown, data: unknown) {
    const key = checkKey(keyIn);
    requireOpen(userId, dayNo);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('invalid_draft');
    const json = JSON.stringify(data);
    if (json.length > MAX_DRAFT) throw new AppError('invalid_draft');
    q.saveDraft.run(userId, dayNo, key, json);
  }

  function complete(userId: number, dayNo: number) {
    requireOpen(userId, dayNo);
    const st = state(userId, dayNo);
    if (!st.allDone) throw new AppError('activities_not_done');
    const today = o.today();
    const minutes = ACTIVITIES.reduce((n, a) => n + a.minutes, 0);
    tx(() => {
      q.complete.run(o.now(), today, userId, dayNo);
      q.clearDrafts.run(userId, dayNo);
      o.onLessonComplete(userId, dayNo, today, minutes, getDay(dayNo)!.vocabulary.map((w) => w.en));
    });
    return { state: state(userId, dayNo), overview: overview(userId) };
  }

  function summary(userId: number) {
    if (!o.hasPath(userId)) return null;
    const ov = overview(userId);
    const cur = ov.currentDay ? ov.days[ov.currentDay - 1] : null;
    return { courseDays: ov.courseDays, completedDays: ov.completedDays, finished: ov.finished, currentDay: ov.currentDay, status: cur?.status ?? null, percent: cur?.percent ?? 0, title: cur?.title ?? null };
  }

  return { overview, open, start, pause, pauseAll, heartbeat, task, saveDraft, complete, summary, state };
}

export type Daily = ReturnType<typeof createDaily>;
