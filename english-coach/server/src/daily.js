/**
 * Phase 2 — the daily 60-minute lesson.
 *
 * Timers are kept on the server so progress survives closing the app:
 *  - start  → running_since = now
 *  - pause  → elapsed += now - running_since
 *  - the open app sends a heartbeat every few seconds; if heartbeats stop (app closed,
 *    phone locked) the timer stops counting GRACE_MS after the last heartbeat.
 * An activity is done only when its timer reached the full time AND its task was finished.
 * The lesson can be marked complete only when all six activities are done.
 */
import { ACTIVITIES, COURSE_DAYS, getDay, publicDay, reviewItems } from './data/starterCourse.js';

const ACTIVITY_KEYS = ACTIVITIES.map((a) => a.key);

export function registerDaily(app, { db, auth, HttpError, tx, localDate, recordLesson, hasPath, onReviewAnswers = () => {}, clock = Date.now, timeScale = 1, graceMs = 30_000 }) {
  const requiredMs = (a) => Math.max(1000, Math.round(a.minutes * 60_000 * timeScale));
  const totalMs = ACTIVITIES.reduce((n, a) => n + requiredMs(a), 0);

  const q = {
    sessions: db.prepare('SELECT * FROM daily_sessions WHERE user_id = ? ORDER BY day_no'),
    session: db.prepare('SELECT * FROM daily_sessions WHERE user_id = ? AND day_no = ?'),
    rows: db.prepare('SELECT * FROM daily_activities WHERE user_id = ? AND day_no = ?'),
    insertSession: db.prepare('INSERT INTO daily_sessions (user_id, day_no, started_at) VALUES (?, ?, ?)'),
    insertRow: db.prepare('INSERT OR IGNORE INTO daily_activities (user_id, day_no, activity_key) VALUES (?, ?, ?)'),
    saveTimer: db.prepare('UPDATE daily_activities SET elapsed_ms = ?, running_since = ?, last_beat = ? WHERE user_id = ? AND day_no = ? AND activity_key = ?'),
    saveTask: db.prepare('UPDATE daily_activities SET task_done = 1, result = ? WHERE user_id = ? AND day_no = ? AND activity_key = ?'),
    complete: db.prepare("UPDATE daily_sessions SET status = 'completed', completed_at = ?, study_date = ? WHERE user_id = ? AND day_no = ?"),
  };

  // ---------- timer core ----------
  /** Bring a row's elapsed time up to date. Stops the timer if time is up or heartbeats stopped. */
  function checkpoint(userId, dayNo, row, now) {
    const act = ACTIVITIES.find((a) => a.key === row.activity_key);
    const req = requiredMs(act);
    if (row.running_since == null) return row;
    const beat = row.last_beat ?? row.running_since;
    const end = Math.min(now, beat + graceMs);
    const elapsed = Math.min(req, row.elapsed_ms + Math.max(0, end - row.running_since));
    const alive = now <= beat + graceMs && elapsed < req;
    const next = { ...row, elapsed_ms: elapsed, running_since: alive ? now : null, last_beat: alive ? row.last_beat : null };
    q.saveTimer.run(next.elapsed_ms, next.running_since, next.last_beat, userId, dayNo, row.activity_key);
    return next;
  }

  function loadRows(userId, dayNo, now) {
    const map = Object.fromEntries(q.rows.all(userId, dayNo).map((r) => [r.activity_key, r]));
    for (const k of ACTIVITY_KEYS) if (map[k]) map[k] = checkpoint(userId, dayNo, map[k], now);
    return map;
  }

  const isDone = (row, act) => Boolean(row && row.task_done && row.elapsed_ms >= requiredMs(act));

  // ---------- access rules ----------
  function access(userId, dayNo, today) {
    if (!Number.isInteger(dayNo) || dayNo < 1 || dayNo > COURSE_DAYS) throw new HttpError(404, 'day_not_found');
    const sessions = q.sessions.all(userId);
    const completed = sessions.filter((s) => s.status === 'completed');
    const last = completed.sort((a, b) => b.completed_at - a.completed_at)[0];
    if (completed.some((s) => s.day_no === dayNo)) return 'completed';
    if (dayNo === completed.length + 1) {
      if (last && last.study_date === today) return 'tomorrow'; // one lesson per day
      return sessions.some((s) => s.day_no === dayNo) ? 'in_progress' : 'available';
    }
    return 'locked';
  }

  function stateDto(userId, dayNo, today) {
    const now = clock();
    const status = access(userId, dayNo, today);
    const rows = loadRows(userId, dayNo, now);
    let firstOpen = null;
    let progress = 0;
    const activities = ACTIVITIES.map((a) => {
      const r = rows[a.key];
      const req = requiredMs(a);
      const elapsed = status === 'completed' ? req : r?.elapsed_ms ?? 0;
      const taskDone = status === 'completed' || Boolean(r?.task_done);
      const done = status === 'completed' || isDone(r, a);
      if (!done && firstOpen === null) firstOpen = a.key;
      progress += done ? req : req * (0.8 * Math.min(1, elapsed / req) + 0.2 * (taskDone ? 1 : 0));
      const result = r?.result ? JSON.parse(r.result) : null;
      return {
        key: a.key, title: a.title, icon: a.icon, minutes: a.minutes, requiredMs: req,
        elapsedMs: elapsed, remainingMs: Math.max(0, req - elapsed),
        running: status !== 'completed' && r?.running_since != null,
        started: elapsed > 0 || r?.running_since != null,
        taskDone, done, result,
      };
    });
    const allDone = activities.every((a) => a.done);
    return {
      day: dayNo, status, serverNow: now, activities,
      currentKey: firstOpen,
      allDone,
      percent: status === 'completed' ? 100 : allDone ? 100 : Math.min(99, Math.floor((progress / totalMs) * 100)),
      remainingMs: activities.reduce((n, a) => n + a.remainingMs, 0),
      totalMs,
    };
  }

  function requireOpen(userId, dayNo, today) {
    if (!hasPath(userId)) throw new HttpError(409, 'placement_required');
    const status = access(userId, dayNo, today);
    if (status === 'locked') throw new HttpError(403, 'day_locked');
    if (status === 'tomorrow') throw new HttpError(403, 'come_back_tomorrow');
    if (status === 'completed') throw new HttpError(409, 'day_already_completed');
    return status;
  }

  function ensureSession(userId, dayNo, now) {
    if (!q.session.get(userId, dayNo)) {
      tx(db, () => {
        q.insertSession.run(userId, dayNo, now);
        for (const k of ACTIVITY_KEYS) q.insertRow.run(userId, dayNo, k);
      });
    }
  }

  function parseParams(req) {
    const dayNo = Number(req.params.day);
    const key = req.params.key;
    if (key !== undefined && !ACTIVITY_KEYS.includes(key)) throw new HttpError(404, 'activity_not_found');
    return { dayNo, key, today: localDate(req.body?.today ?? req.query.today) };
  }

  /** Activities must be done in order. */
  function assertReachable(rows, key) {
    for (const a of ACTIVITIES) {
      if (a.key === key) return;
      if (!isDone(rows[a.key], a)) throw new HttpError(409, 'previous_activity_not_done');
    }
  }

  // ---------- task validation ----------
  const isIdxList = (arr, lens) => Array.isArray(arr) && arr.length === lens.length
    && arr.every((v, i) => Number.isInteger(v) && v >= 0 && v < lens[i]);
  const scoreOf = (answers, keyed) => answers.reduce((n, v, i) => n + (v === keyed[i].answer ? 1 : 0), 0);

  function validateTask(dayNo, key, result, userId, today) {
    const d = getDay(dayNo);
    const r = result && typeof result === 'object' ? result : {};
    switch (key) {
      case 'listening': {
        const qs = d.listening.questions;
        if (!isIdxList(r.answers, qs.map((x) => x.options.length))) throw new HttpError(400, 'task_incomplete');
        return { score: scoreOf(r.answers, qs), total: qs.length };
      }
      case 'vocabulary': {
        const seen = new Set(Array.isArray(r.seen) ? r.seen : []);
        if (!d.vocabulary.every((w) => seen.has(w.en))) throw new HttpError(400, 'task_incomplete');
        return { words: d.vocabulary.length };
      }
      case 'video': {
        const tr = d.video.translate;
        if (r.watched !== true || !isIdxList(r.answers, tr.map((x) => x.options.length))) throw new HttpError(400, 'task_incomplete');
        return { score: scoreOf(r.answers, tr), total: tr.length };
      }
      case 'conversation': {
        const c = d.conversation;
        if (r.turns !== c.turns.length || r.repeats !== c.repeat.length) throw new HttpError(400, 'task_incomplete');
        return { turns: c.turns.length, repeats: c.repeat.length, spoken: Number.isInteger(r.spoken) ? Math.min(r.spoken, c.turns.length) : 0 };
      }
      case 'review': {
        const items = reviewItems(dayNo);
        if (!isIdxList(r.answers, items.map((x) => x.options.length))) throw new HttpError(400, 'task_incomplete');
        onReviewAnswers(userId, items.map((x, i) => [x.en, r.answers[i] === x.answer]), today);
        return { score: scoreOf(r.answers, items), total: items.length };
      }
      case 'quiz': {
        const qs = d.quiz;
        if (!isIdxList(r.answers, qs.map((x) => x.options.length))) throw new HttpError(400, 'task_incomplete');
        return { score: scoreOf(r.answers, qs), total: qs.length, correct: qs.map((x) => x.answer), answers: r.answers };
      }
      default: throw new HttpError(404, 'activity_not_found');
    }
  }

  // ---------- routes ----------
  function overview(userId, today) {
    const days = [];
    let current = null;
    for (let n = 1; n <= COURSE_DAYS; n++) {
      const status = access(userId, n, today);
      const d = getDay(n);
      let percent = status === 'completed' ? 100 : 0;
      if (status === 'in_progress') percent = stateDto(userId, n, today).percent;
      if (current === null && ['available', 'in_progress', 'tomorrow'].includes(status)) current = n;
      days.push({ day: n, title: d.title, goal: d.goal, status, percent });
    }
    const completed = days.filter((d) => d.status === 'completed').length;
    return { courseDays: COURSE_DAYS, completedDays: completed, finished: completed === COURSE_DAYS, currentDay: current, days };
  }

  app.get('/api/daily', auth, (req, res) => {
    if (!hasPath(req.user.id)) throw new HttpError(409, 'placement_required');
    res.json({ ...overview(req.user.id, localDate(req.query.today)), activities: ACTIVITIES.map((a) => ({ key: a.key, title: a.title, minutes: a.minutes })) });
  });

  app.get('/api/daily/:day', auth, (req, res) => {
    const { dayNo, today } = parseParams(req);
    if (!hasPath(req.user.id)) throw new HttpError(409, 'placement_required');
    const status = access(req.user.id, dayNo, today);
    if (status === 'locked') throw new HttpError(403, 'day_locked');
    if (status === 'tomorrow') throw new HttpError(403, 'come_back_tomorrow');
    const content = publicDay(dayNo);
    res.json({ content, state: stateDto(req.user.id, dayNo, today) });
  });

  app.post('/api/daily/:day/activity/:key/start', auth, (req, res) => {
    const { dayNo, key, today } = parseParams(req);
    const userId = req.user.id;
    requireOpen(userId, dayNo, today);
    const now = clock();
    ensureSession(userId, dayNo, now);
    const rows = loadRows(userId, dayNo, now);
    assertReachable(rows, key);
    const act = ACTIVITIES.find((a) => a.key === key);
    tx(db, () => {
      // Only one timer runs at a time.
      for (const k of ACTIVITY_KEYS) {
        if (k !== key && rows[k].running_since != null) q.saveTimer.run(rows[k].elapsed_ms, null, null, userId, dayNo, k);
      }
      const r = rows[key];
      if (r.elapsed_ms < requiredMs(act) && r.running_since == null) q.saveTimer.run(r.elapsed_ms, now, now, userId, dayNo, key);
    });
    res.json({ state: stateDto(userId, dayNo, today) });
  });

  app.post('/api/daily/:day/activity/:key/pause', auth, (req, res) => {
    const { dayNo, key, today } = parseParams(req);
    const userId = req.user.id;
    requireOpen(userId, dayNo, today);
    const row = loadRows(userId, dayNo, clock())[key];
    if (row && row.running_since != null) q.saveTimer.run(row.elapsed_ms, null, null, userId, dayNo, key);
    res.json({ state: stateDto(userId, dayNo, today) });
  });

  app.post('/api/daily/:day/heartbeat', auth, (req, res) => {
    const { dayNo, today } = parseParams(req);
    const userId = req.user.id;
    requireOpen(userId, dayNo, today);
    const now = clock();
    const rows = loadRows(userId, dayNo, now); // stops timers whose heartbeat expired
    for (const k of ACTIVITY_KEYS) {
      const r = rows[k];
      if (r && r.running_since != null) q.saveTimer.run(r.elapsed_ms, r.running_since, now, userId, dayNo, k);
    }
    res.json({ state: stateDto(userId, dayNo, today) });
  });

  app.post('/api/daily/:day/activity/:key/task', auth, (req, res) => {
    const { dayNo, key, today } = parseParams(req);
    const userId = req.user.id;
    requireOpen(userId, dayNo, today);
    const now = clock();
    const rows = loadRows(userId, dayNo, now);
    if (!rows[key] || (rows[key].elapsed_ms === 0 && rows[key].running_since == null)) throw new HttpError(409, 'activity_not_started');
    assertReachable(rows, key);
    if (rows[key].task_done) throw new HttpError(409, 'task_already_done');
    const result = validateTask(dayNo, key, req.body?.result, userId, today);
    q.saveTask.run(JSON.stringify(result), userId, dayNo, key);
    res.json({ result, state: stateDto(userId, dayNo, today) });
  });

  app.post('/api/daily/:day/complete', auth, (req, res) => {
    const { dayNo, today } = parseParams(req);
    const userId = req.user.id;
    requireOpen(userId, dayNo, today);
    const state = stateDto(userId, dayNo, today);
    if (!state.allDone) {
      return res.status(409).json({ error: 'activities_not_done', pending: state.activities.filter((a) => !a.done).map((a) => a.key) });
    }
    const words = getDay(dayNo).vocabulary.map((w) => w.en);
    const minutes = ACTIVITIES.reduce((n, a) => n + a.minutes, 0);
    tx(db, () => {
      q.complete.run(clock(), today, userId, dayNo);
      recordLesson(userId, today, minutes, words);
    });
    res.status(201).json({ ok: true, state: stateDto(userId, dayNo, today), overview: overview(userId, today) });
  });

  /** Short summary for the dashboard. */
  return {
    summary(userId, today) {
      const o = overview(userId, today);
      const cur = o.currentDay ? o.days[o.currentDay - 1] : null;
      return { courseDays: o.courseDays, completedDays: o.completedDays, finished: o.finished, currentDay: o.currentDay, status: cur?.status ?? null, percent: cur?.percent ?? 0, title: cur?.title ?? null };
    },
  };
}
