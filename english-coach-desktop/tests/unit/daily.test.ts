import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createDaily } from '../../src/main/daily';
import { ACTIVITIES, COURSE_DAYS, getDay, reviewItems, publicDay } from '../../src/main/data/course';
import type { ActivityKey } from '../../src/shared/course';

function setup() {
  const db = openDb(':memory:');
  let t = Date.UTC(2026, 0, 10, 9);          // fake clock
  let day = '2026-01-10';
  const acc = createAccounts(db, { now: () => new Date(t) });
  const daily = createDaily(db, {
    now: () => t, today: () => day, timeScale: 1, graceMs: 30_000,
    hasPath: (u) => acc.hasPath(u), onLessonComplete: (u, d, today, m, w) => acc.recordLesson(u, d, today, m, w),
  });
  const { userId } = acc.register({ name: 'Ahmed', email: 'a@t.io', password: 'password1' });
  /** The open window sends a heartbeat every 10 s (like the real program). */
  const run = (ms: number, dayNo = 1) => { for (let left = ms; left > 0; left -= 10_000) { t += Math.min(10_000, left); daily.heartbeat(userId, dayNo); } };
  return { db, acc, daily, userId, run, tick: (ms: number) => { t += ms; }, setDay: (d: string) => { day = d; } };
}
const MIN = 60_000;
const minutes = (k: ActivityKey) => ACTIVITIES.find((a) => a.key === k)!.minutes;

/** A correct task result for every activity of day n. */
function goodResult(n: number, k: ActivityKey) {
  const d = getDay(n)!;
  switch (k) {
    case 'listening': return { answers: d.listening.questions.map((q) => q.answer) };
    case 'vocabulary': return { seen: d.vocabulary.map((w) => w.en) };
    case 'video': return { watched: true, answers: d.video.translate.map((q) => q.answer) };
    case 'conversation': return { turns: d.conversation.turns.length, repeats: d.conversation.repeat.length, recorded: 2 };
    case 'review': return { answers: reviewItems(n).map((q) => q.answer) };
    case 'quiz': return { answers: d.quiz.map((q) => q.answer) };
  }
}

test('content: 7 days, 60 minutes, every question has its correct answer among the options; quiz answers hidden', () => {
  assert.equal(COURSE_DAYS, 7);
  assert.equal(ACTIVITIES.reduce((n, a) => n + a.minutes, 0), 60);
  for (let n = 1; n <= 7; n++) {
    const d = getDay(n)!;
    for (const q of [...d.listening.questions, ...d.video.translate, ...d.quiz, ...reviewItems(n)]) {
      assert.ok(q.answer >= 0 && q.answer < q.options.length && new Set(q.options).size === q.options.length, `day ${n}`);
    }
    assert.ok(d.vocabulary.length >= 6 && d.conversation.turns.length >= 4);
    assert.ok(publicDay(n)!.quiz.every((q) => !('answer' in q)));
  }
});

test('placement required, then only day 1 is open; activities must go in order', () => {
  const { acc, daily, userId } = setup();
  assert.throws(() => daily.overview(userId), /placement_required/);
  acc.submitPlacement(userId, {});
  const ov = daily.overview(userId);
  assert.deepEqual(ov.days.map((d) => d.status), ['available', 'locked', 'locked', 'locked', 'locked', 'locked', 'locked']);
  assert.throws(() => daily.open(userId, 2), /day_locked/);
  assert.throws(() => daily.start(userId, 1, 'vocabulary'), /previous_activity_not_done/);
  assert.throws(() => daily.start(userId, 1, 'hacking'), /activity_not_found/);
});

test('timers: start, pause, resume; heartbeat keeps it alive; closing the window stops counting after the grace period', () => {
  const { acc, daily, userId, tick, run } = setup();
  acc.submitPlacement(userId, {});
  let s = daily.start(userId, 1, 'listening');
  assert.equal(s.activities[0].running, true);
  run(2 * MIN); s = daily.state(userId, 1);
  assert.equal(s.activities[0].elapsedMs, 2 * MIN);
  s = daily.pause(userId, 1, 'listening');
  tick(10 * MIN); // paused time does not count
  s = daily.state(userId, 1);
  assert.equal(s.activities[0].elapsedMs, 2 * MIN);
  assert.equal(s.activities[0].running, false);
  daily.start(userId, 1, 'listening');
  tick(20_000); daily.heartbeat(userId, 1);
  tick(5 * MIN); // no heartbeat: window closed → counts only 30 s grace
  s = daily.state(userId, 1);
  assert.equal(s.activities[0].elapsedMs, 2 * MIN + 20_000 + 30_000);
  assert.equal(s.activities[0].running, false);
  assert.ok(s.percent > 0 && s.percent < 10);
});

test('an activity is done only with full time AND its task; wrong/incomplete tasks refused; drafts saved', () => {
  const { acc, daily, userId, run } = setup();
  acc.submitPlacement(userId, {});
  assert.throws(() => daily.task(userId, 1, 'listening', goodResult(1, 'listening')), /activity_not_started/);
  daily.start(userId, 1, 'listening');
  assert.throws(() => daily.task(userId, 1, 'listening', { answers: [0] }), /task_incomplete/);
  const r = daily.task(userId, 1, 'listening', goodResult(1, 'listening'));
  assert.equal(r.result.score, r.result.total);
  assert.equal(r.state.activities[0].done, false, 'task done but time left');
  assert.throws(() => daily.task(userId, 1, 'listening', goodResult(1, 'listening')), /task_already_done/);
  daily.saveDraft(userId, 1, 'vocabulary', { seen: ['hello'] });
  assert.deepEqual(daily.open(userId, 1).drafts.vocabulary, { seen: ['hello'] });
  assert.throws(() => daily.saveDraft(userId, 1, 'vocabulary', { big: 'x'.repeat(30_000) }), /invalid_draft/);
  run(10 * MIN);
  const s = daily.state(userId, 1);
  assert.equal(s.activities[0].done, true);
  assert.equal(s.currentKey, 'vocabulary');
  assert.throws(() => daily.complete(userId, 1), /activities_not_done/);
});

test('full day: complete → words learned, lesson counted, streak; next day opens only tomorrow', () => {
  const { acc, daily, userId, run, setDay, db } = setup();
  acc.submitPlacement(userId, {});
  for (const a of ACTIVITIES) {
    daily.start(userId, 1, a.key);
    run(minutes(a.key) * MIN);
    daily.task(userId, 1, a.key, goodResult(1, a.key));
  }
  assert.equal(daily.state(userId, 1).allDone, true);
  assert.equal(daily.state(userId, 1).percent, 100);
  const done = daily.complete(userId, 1);
  assert.equal(done.state.status, 'completed');
  assert.equal(done.overview.completedDays, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM daily_drafts').get().n, 0, 'drafts cleared');
  const home = acc.home(userId, daily.summary(userId));
  assert.equal(home.stats.wordsLearned, getDay(1)!.vocabulary.length);
  assert.equal(home.stats.streak, 1);
  assert.equal(home.path!.stageProgress.done, 1);
  assert.equal(home.daily!.status, 'tomorrow');
  assert.throws(() => daily.start(userId, 2, 'listening'), /come_back_tomorrow/);
  setDay('2026-01-11');
  assert.equal(daily.overview(userId).days[1].status, 'available');
  assert.equal(daily.overview(userId).days[0].status, 'completed');
  assert.throws(() => daily.start(userId, 1, 'listening'), /day_already_completed/);
});
