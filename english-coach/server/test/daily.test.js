import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { ACTIVITIES, getDay, reviewItems, COURSE_DAYS } from '../src/data/starterCourse.js';

// A fake clock lets the test "wait" 20 minutes instantly.
let now = Date.UTC(2026, 10, 28, 8, 0, 0);
const GRACE = 30_000;
let server, base;

before(async () => {
  const app = createApp({ db: openDb(':memory:'), secret: 't', clock: () => now, graceMs: GRACE });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
}

const MIN = 60_000;
/** Advance time while sending heartbeats like the open app does. */
async function runFor(api, day, ms, today) {
  const step = 10_000;
  for (let t = 0; t < ms; t += step) { now += Math.min(step, ms - t); await api('POST', `/api/daily/${day}/heartbeat`, { today }); }
}

/** A valid finished task for each activity. */
function taskFor(dayNo, key, { correct = true } = {}) {
  const d = getDay(dayNo);
  const pick = (list) => list.map((x) => (correct ? x.answer : (x.answer + 1) % x.options.length));
  switch (key) {
    case 'listening': return { answers: pick(d.listening.questions) };
    case 'vocabulary': return { seen: d.vocabulary.map((w) => w.en) };
    case 'video': return { watched: true, answers: pick(d.video.translate) };
    case 'conversation': return { turns: d.conversation.turns.length, repeats: d.conversation.repeat.length, spoken: 2 };
    case 'review': return { answers: pick(reviewItems(dayNo)) };
    case 'quiz': return { answers: pick(d.quiz) };
    default: return {};
  }
}

async function finishDay(api, day, today) {
  for (const a of ACTIVITIES) {
    assert.equal((await api('POST', `/api/daily/${day}/activity/${a.key}/start`, { today })).status, 200);
    await runFor(api, day, a.minutes * MIN, today);
    const t = await api('POST', `/api/daily/${day}/activity/${a.key}/task`, { today, result: taskFor(day, a.key) });
    assert.equal(t.status, 200, `${a.key}: ${JSON.stringify(t.body)}`);
  }
  return api('POST', `/api/daily/${day}/complete`, { today });
}

test('course content is complete and sums to 60 minutes', () => {
  assert.equal(ACTIVITIES.reduce((n, a) => n + a.minutes, 0), 60);
  assert.equal(COURSE_DAYS, 7);
  for (let n = 1; n <= 7; n++) {
    const d = getDay(n);
    assert.ok(d.listening.lines.length >= 6 && d.listening.questions.length === 3, `day ${n} listening`);
    assert.ok(d.vocabulary.length >= 8, `day ${n} vocabulary`);
    assert.ok(d.video.scenes.length >= 6 && d.video.translate.length === 3, `day ${n} video`);
    assert.ok(d.conversation.turns.length >= 6 && d.conversation.repeat.length === 5, `day ${n} conversation`);
    assert.equal(d.quiz.length, 6, `day ${n} quiz`);
    for (const q of [...d.listening.questions, ...d.video.translate, ...d.quiz]) {
      assert.ok(q.answer >= 0 && q.answer < q.options.length);
    }
    const items = reviewItems(n);
    assert.ok(items.length >= 8);
    for (const it of items) assert.equal(new Set(it.options).size, it.options.length, `duplicate options in review ${n}`);
  }
  // The correct answer is not always in the same position.
  const positions = new Set([1, 2, 3, 4, 5, 6, 7].flatMap((n) => getDay(n).quiz.map((q) => q.answer)));
  assert.ok(positions.size >= 2);
});

test('daily lesson: timers, order, persistence, completion rules, one lesson per day', async () => {
  const api = client();
  const today = '2026-11-28';
  await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'daily@test.com', password: 'secret123' });

  // Placement is required first
  assert.equal((await api('GET', '/api/daily')).status, 409);
  await api('POST', '/api/placement/submit', { answers: {} });

  let o = await api('GET', `/api/daily?today=${today}`);
  assert.equal(o.status, 200);
  assert.equal(o.body.currentDay, 1);
  assert.deepEqual(o.body.days.map((d) => d.status), ['available', 'locked', 'locked', 'locked', 'locked', 'locked', 'locked']);
  assert.equal((await api('GET', `/api/daily/2?today=${today}`)).status, 403);

  // Content: quiz answers are not sent to the browser
  let d = await api('GET', `/api/daily/1?today=${today}`);
  assert.ok(d.body.content.quiz.every((q) => !('answer' in q)));
  assert.equal(d.body.state.percent, 0);
  assert.equal(d.body.state.remainingMs, 60 * MIN);
  assert.equal(d.body.state.currentKey, 'listening');

  // Cannot skip ahead, cannot submit a task before starting
  assert.equal((await api('POST', '/api/daily/1/activity/vocabulary/start', { today })).body.error, 'previous_activity_not_done');
  assert.equal((await api('POST', '/api/daily/1/activity/listening/task', { today, result: taskFor(1, 'listening') })).body.error, 'activity_not_started');

  // Start → 4 minutes → pause → 10 minutes later nothing counted
  await api('POST', '/api/daily/1/activity/listening/start', { today });
  await runFor(api, 1, 4 * MIN, today);
  let s = (await api('POST', '/api/daily/1/activity/listening/pause', { today })).body.state;
  assert.equal(s.activities[0].elapsedMs, 4 * MIN);
  assert.equal(s.activities[0].running, false);
  now += 10 * MIN;
  s = (await api('GET', `/api/daily/1?today=${today}`)).body.state;
  assert.equal(s.activities[0].elapsedMs, 4 * MIN);
  assert.ok(s.percent > 0 && s.percent < 10);

  // Resume, then the app is closed (no heartbeats): only GRACE is counted
  await api('POST', '/api/daily/1/activity/listening/start', { today });
  now += 2 * 60 * MIN;
  s = (await api('GET', `/api/daily/1?today=${today}`)).body.state;
  assert.equal(s.activities[0].elapsedMs, 4 * MIN + GRACE);
  assert.equal(s.activities[0].running, false);

  // Task done but time not finished → activity not done, can't move on
  await api('POST', '/api/daily/1/activity/listening/start', { today });
  const t = await api('POST', '/api/daily/1/activity/listening/task', { today, result: taskFor(1, 'listening') });
  assert.equal(t.body.result.score, 3);
  assert.equal(t.body.state.activities[0].done, false);
  assert.equal((await api('POST', '/api/daily/1/activity/vocabulary/start', { today })).status, 409);

  // Can't complete the lesson yet
  let c = await api('POST', '/api/daily/1/complete', { today });
  assert.equal(c.status, 409);
  assert.equal(c.body.error, 'activities_not_done');
  assert.equal(c.body.pending.length, 6);

  // Timer caps at 10 minutes and stops by itself
  await runFor(api, 1, 10 * MIN, today);
  s = (await api('GET', `/api/daily/1?today=${today}`)).body.state;
  assert.equal(s.activities[0].elapsedMs, 10 * MIN);
  assert.equal(s.activities[0].done, true);
  assert.equal(s.activities[0].running, false);
  assert.equal(s.currentKey, 'vocabulary');

  // Incomplete task payloads are rejected
  await api('POST', '/api/daily/1/activity/vocabulary/start', { today });
  const partial = await api('POST', '/api/daily/1/activity/vocabulary/task', { today, result: { seen: ['hello'] } });
  assert.equal(partial.body.error, 'task_incomplete');
  await runFor(api, 1, 10 * MIN, today);
  await api('POST', '/api/daily/1/activity/vocabulary/task', { today, result: taskFor(1, 'vocabulary') });

  // Finish the rest; quiz is graded on the server
  for (const a of ACTIVITIES.slice(2)) {
    await api('POST', `/api/daily/1/activity/${a.key}/start`, { today });
    await runFor(api, 1, a.minutes * MIN, today);
    const r = await api('POST', `/api/daily/1/activity/${a.key}/task`, { today, result: taskFor(1, a.key, { correct: a.key !== 'quiz' }) });
    assert.equal(r.status, 200, a.key);
    if (a.key === 'quiz') { assert.equal(r.body.result.score, 0); assert.equal(r.body.result.correct.length, 6); }
  }
  s = (await api('GET', `/api/daily/1?today=${today}`)).body.state;
  assert.equal(s.allDone, true);
  assert.equal(s.percent, 100);

  c = await api('POST', '/api/daily/1/complete', { today });
  assert.equal(c.status, 201);
  assert.equal(c.body.state.status, 'completed');

  // Dashboard: words + streak updated, next day locked until tomorrow
  let dash = (await api('GET', `/api/dashboard?today=${today}`)).body;
  assert.equal(dash.wordsLearned, getDay(1).vocabulary.length);
  assert.equal(dash.streak, 1);
  assert.equal(dash.daily.completedDays, 1);
  assert.equal(dash.daily.currentDay, 2);
  assert.equal(dash.daily.status, 'tomorrow');
  assert.equal((await api('POST', '/api/daily/2/activity/listening/start', { today })).body.error, 'come_back_tomorrow');
  assert.equal((await api('POST', '/api/daily/1/complete', { today })).status, 409);
  // Completed day stays viewable
  assert.equal((await api('GET', `/api/daily/1?today=${today}`)).body.state.status, 'completed');

  // Next day: day 2 opens
  now += 24 * 60 * MIN;
  const tomorrow = '2026-11-29';
  o = await api('GET', `/api/daily?today=${tomorrow}`);
  assert.equal(o.body.days[1].status, 'available');
  c = await finishDay(api, 2, tomorrow);
  assert.equal(c.status, 201);
  dash = (await api('GET', `/api/dashboard?today=${tomorrow}`)).body;
  assert.equal(dash.streak, 2);
  assert.equal(dash.wordsLearned, getDay(1).vocabulary.length + getDay(2).vocabulary.length);

  // Phase 3 link: lesson words are in the notebook, and the lesson's review activity fed spaced repetition
  const nb = (await api('GET', `/api/words/notebook?today=${tomorrow}`)).body;
  assert.equal(nb.counts.all, 16);
  const kinds = new Set();
  for (const w of nb.words.filter((x) => getDay(1).vocabulary.some((v) => v.en === x.en))) {
    for (const h of (await api('GET', `/api/words/word/${w.id}?today=${tomorrow}`)).body.history) kinds.add(h.kind);
  }
  assert.ok(kinds.has('lesson_review'), 'review activity answers recorded in SRS');
});

test('each user has separate progress', async () => {
  const a = client();
  await a('POST', '/api/auth/register', { name: 'Other', email: 'other@test.com', password: 'secret123' });
  await a('POST', '/api/placement/submit', { answers: {} });
  const s = (await a('GET', '/api/daily/1?today=2026-11-28')).body.state;
  assert.equal(s.percent, 0);
  assert.equal(s.status, 'available');
});
