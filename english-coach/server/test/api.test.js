import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { QUESTIONS, grade } from '../src/data/placement.js';

let server, base;

before(async () => {
  const app = createApp({ db: openDb(':memory:'), secret: 'test-secret' });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

/** Tiny client that keeps the session cookie. */
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
}

const answersFor = (pred) => Object.fromEntries(QUESTIONS.map((q) => [q.id, pred(q) ? q.answer : null]));

test('grading maps tiers to levels', () => {
  assert.equal(grade({}).level, 'pre_a1');
  assert.equal(grade(answersFor((q) => q.tier === 0)).level, 'a1');
  assert.equal(grade(answersFor((q) => q.tier <= 1)).level, 'a2');
  assert.equal(grade(answersFor((q) => q.tier <= 2)).level, 'b1');
  assert.equal(grade(answersFor(() => true)).level, 'b2');
  // Passing hard questions without the basics does not skip levels.
  assert.equal(grade(answersFor((q) => q.tier >= 1)).level, 'pre_a1');
});

test('register validation and duplicate email', async () => {
  const api = client();
  assert.equal((await api('POST', '/api/auth/register', { name: 'A', email: 'x@y.com', password: '12345678' })).body.error, 'invalid_name');
  assert.equal((await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'bad', password: '12345678' })).body.error, 'invalid_email');
  assert.equal((await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'a@b.com', password: '123' })).body.error, 'weak_password');
  assert.equal((await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'dup@test.com', password: 'password1' })).status, 201);
  const dup = await client()('POST', '/api/auth/register', { name: 'Other', email: 'DUP@test.com', password: 'password1' });
  assert.equal(dup.status, 409);
});

test('protected routes need a session', async () => {
  const api = client();
  assert.equal((await api('GET', '/api/dashboard')).status, 401);
  assert.equal((await api('GET', '/api/profile')).status, 401);
});

test('full learner flow: register → profile → placement → dashboard → lesson', async () => {
  const api = client();
  const reg = await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'ahmed@test.com', password: 'secret123', uiLanguage: 'ar' });
  assert.equal(reg.status, 201);

  // Login with wrong + right password
  const anon = client();
  assert.equal((await anon('POST', '/api/auth/login', { email: 'ahmed@test.com', password: 'nope-nope' })).status, 401);
  assert.equal((await anon('POST', '/api/auth/login', { email: 'Ahmed@Test.com', password: 'secret123' })).status, 200);

  // Profile defaults and update
  let p = await api('GET', '/api/profile');
  assert.equal(p.body.profile.dailyMinutes, 60);
  assert.equal(p.body.profile.goal, 'fluent_speaking');
  assert.equal(p.body.placement, null);
  const upd = await api('PUT', '/api/profile', { name: 'Ahmed S', dailyMinutes: 60, field: '', uiLanguage: 'en', goal: 'fluent_speaking' });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.user.name, 'Ahmed S');
  assert.equal(upd.body.profile.uiLanguage, 'en');
  assert.equal((await api('PUT', '/api/profile', { dailyMinutes: 5 })).status, 400);

  // Dashboard before placement; lesson blocked
  let d = await api('GET', '/api/dashboard?today=2026-11-28');
  assert.equal(d.body.hasPlacement, false);
  assert.equal((await api('GET', '/api/lesson/today')).status, 409);

  // Questions never leak answers
  const qs = await api('GET', '/api/placement/questions');
  assert.equal(qs.body.questions.length, QUESTIONS.length);
  assert.ok(qs.body.questions.every((q) => !('answer' in q)));
  assert.ok(qs.body.sections.length === 5);

  // Absolute beginner: only some foundation answers right
  const answers = answersFor((q) => ['l1', 'w1'].includes(q.id));
  const sub = await api('POST', '/api/placement/submit', { answers });
  assert.equal(sub.status, 201);
  assert.equal(sub.body.result.level, 'pre_a1');
  assert.equal(sub.body.result.score, 2);
  assert.equal(sub.body.path.currentStageIndex, 0);
  assert.equal(sub.body.path.stages[0].status, 'current');
  assert.equal(sub.body.path.progressPercent, 0);

  // Saved result readable again
  const saved = await api('GET', '/api/placement/result');
  assert.equal(saved.body.result.level, 'pre_a1');

  // Day 1 lesson
  let l = await api('GET', '/api/lesson/today?today=2026-11-28');
  assert.equal(l.body.lesson.words.length, 5);
  assert.equal(l.body.lesson.plan.reduce((n, x) => n + x.minutes, 0), 60);
  const words1 = l.body.lesson.words.map((w) => w.en);
  let c = await api('POST', '/api/lesson/complete', { today: '2026-11-28', minutes: 60, learnedWords: [...words1, 'hacker-word'] });
  assert.equal(c.status, 201);
  assert.equal(c.body.wordsLearned, 5);
  assert.equal(c.body.streak, 1);
  // Can't complete twice the same day
  assert.equal((await api('POST', '/api/lesson/complete', { today: '2026-11-28', learnedWords: words1 })).status, 409);

  // Day 2 → new words, streak 2
  l = await api('GET', '/api/lesson/today?today=2026-11-29');
  assert.notDeepEqual(l.body.lesson.words.map((w) => w.en), words1);
  assert.equal(l.body.lesson.lessonNo, 2);
  c = await api('POST', '/api/lesson/complete', { today: '2026-11-29', minutes: 60, learnedWords: l.body.lesson.words.map((w) => w.en).slice(0, 3) });
  assert.equal(c.body.wordsLearned, 8);
  assert.equal(c.body.streak, 2);

  d = await api('GET', '/api/dashboard?today=2026-11-29');
  assert.equal(d.body.hasPlacement, true);
  assert.equal(d.body.wordsLearned, 8);
  assert.equal(d.body.streak, 2);
  assert.equal(d.body.totalDays, 2);
  assert.equal(d.body.studiedToday, true);
  assert.ok(d.body.path.progressPercent > 0);
  assert.equal(d.body.path.stageProgress.done, 2);

  // A missed day breaks the streak (but total days stay)
  d = await api('GET', '/api/dashboard?today=2026-12-01');
  assert.equal(d.body.streak, 0);
  assert.equal(d.body.totalDays, 2);

  // Retake with a higher score rebuilds the path
  const re = await api('POST', '/api/placement/submit', { answers: answersFor((q) => q.tier <= 1) });
  assert.equal(re.body.result.level, 'a2');
  assert.equal(re.body.path.currentStageIndex, 3);
  assert.equal(re.body.path.stages[0].status, 'skipped');

  // Logout ends session
  await api('POST', '/api/auth/logout');
  assert.equal((await api('GET', '/api/auth/me')).status, 401);
});
