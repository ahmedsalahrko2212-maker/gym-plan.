import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { TRACKS, UNITS } from '../src/data/professional.js';
import { unitQuiz, trackQuiz, checkEmail } from '../src/career.js';
import { assess, buildPlan } from '../src/coach.js';
import { scenarioById } from '../src/tutor/scenarios.js';
import { WORDS, WORD_BY_ID } from '../src/data/wordBank.js';

let server, base, db;
const aiCalls = [];
const fakeAI = {
  enabled: true, model: 'test-model',
  async writing({ task, text }) {
    aiCalls.push({ task, text });
    return { output: { score: 80, corrected: text.replace('i ', 'I '), feedback_ar: 'رسالة جيدة.', mistakes: [{ wrong: 'i', right: 'I', explanation_ar: 'ضمير I يُكتب كبيراً.' }], useful_phrase: { en: 'Thank you for your help.', ar: 'شكراً لمساعدتك.' } } };
  },
};

before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db, secret: 't', ai: fakeAI });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
}
let n = 0;
async function learner() {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Ahmed', email: `c${++n}@t.io`, password: 'password1' });
  await api('POST', '/api/placement/submit', { answers: {} });
  return api;
}
const TODAY = new Date().toISOString().slice(0, 10);

test('professional content: complete, translated, every quiz question has distinct options', () => {
  assert.equal(TRACKS.length, 4);
  assert.deepEqual(UNITS.map((u) => u.id), ['colleagues', 'meetings', 'problems', 'questions', 'phone', 'interviews', 'customers', 'emails']);
  for (const t of TRACKS) {
    assert.ok(t.words.length >= 12 && t.terms.length >= 8, t.id);
    for (const w of t.words) assert.ok(w.every((x) => typeof x === 'string' && x.length), `${t.id} ${w[0]}`);
    for (const l of t.dialogue.lines) assert.ok(l.en && l.ar && t.dialogue.cast[l.who], `${t.id} line`);
    for (const qq of trackQuiz(t)) { assert.equal(new Set(qq.options).size, 4, `${t.id} ${qq.prompt.en}`); assert.ok(qq.answer >= 0); }
  }
  for (const u of UNITS) {
    assert.ok(u.phrases.length >= 6 && u.questions.length >= 3, u.id);
    for (const ph of u.phrases) assert.ok(ph.en && ph.ar && ph.use.ar && ph.use.en, `${u.id} ${ph.en}`);
    for (const l of u.dialogue.lines) assert.ok(l.en && l.ar && u.dialogue.cast[l.who], `${u.id} line`);
    if (u.tutor) assert.ok(scenarioById(u.tutor), `${u.id} scenario`);
    for (const qq of unitQuiz(u)) { assert.ok(new Set(qq.options).size === qq.options.length && qq.options.length >= 3, `${u.id} ${JSON.stringify(qq.prompt)}`); assert.ok(qq.answer >= 0); }
  }
  // professional words live in the word bank (topic "work") with unique ids, but never in the daily word sets
  const pro = WORDS.filter((w) => w.track);
  assert.equal(pro.length, TRACKS.reduce((s, t) => s + t.words.length, 0));
  assert.equal(new Set(WORDS.map((w) => w.id)).size, WORDS.length);
  assert.ok(pro.every((w) => w.topic === 'work'));
});

test('email checks: a good email passes, a weak one shows what is missing', () => {
  const task = UNITS.find((u) => u.id === 'emails').writingTasks[0];
  const good = checkEmail('Dear Mr. Lee,\n\nI am writing to ask for a day off on Thursday. I have a doctor appointment in the morning. I will finish my tasks on Wednesday.\n\nThank you for your help.\nBest regards,\nAhmed', task);
  assert.equal(good.score, 100, JSON.stringify(good.checks));
  const bad = checkEmail('i want holiday tomorrow', task);
  assert.ok(bad.score < 40);
  const by = Object.fromEntries(bad.checks.map((c) => [c.id, c]));
  assert.equal(by.greeting.ok, false);
  assert.equal(by.capitals.ok, false);
  assert.deepEqual(by.keywords.missing, ['day off', 'thursday']);
});

test('career API: field track, words → notebook + review, quizzes saved, writing with AI feedback, per-user data', async () => {
  const api = await learner();
  assert.equal((await client()('GET', '/api/career')).status, 401);
  let ov = (await api('GET', `/api/career?today=${TODAY}`)).body;
  assert.equal(ov.current, 'general');
  assert.equal(ov.units.length, 8);
  assert.equal(ov.units.find((u) => u.id === 'phone').roleplay.scenario, 'pro-phone');

  // change field
  assert.equal((await api('PUT', '/api/career/track', { track: 'space' })).body.error, 'invalid_track');
  assert.equal((await api('PUT', '/api/career/track', { track: 'tech' })).body.current, 'tech');
  assert.equal((await api('GET', '/api/auth/me')).status, 200);

  // specialised words → personal notebook (spaced repetition)
  const tr = (await api('GET', `/api/career/tracks/tech?today=${TODAY}`)).body;
  assert.equal(tr.current, 'tech');
  assert.ok(tr.words === undefined && tr.track.words.every((w) => w.state === null));
  assert.equal(tr.quiz[0].answer, undefined, 'answers are hidden');
  const one = await api('POST', '/api/career/tracks/tech/words', { wordId: 'bug', today: TODAY });
  assert.equal(one.body.added, 1);
  assert.equal((await api('POST', '/api/career/tracks/tech/words', { wordId: 'hello', today: TODAY })).body.error, 'invalid_word');
  const all = await api('POST', '/api/career/tracks/tech/words', { today: TODAY });
  assert.equal(all.body.added, 11);
  const nb = (await api('GET', `/api/words/notebook?today=${TODAY}&topic=work`)).body;
  assert.equal(nb.words.length, 12);
  assert.ok(nb.words.every((w) => w.state.source === 'career'));
  const review = (await api('GET', `/api/words/review?today=${TODAY}`)).body;
  assert.equal(review.dueTotal, 12, 'new career words are reviewed today');

  // the daily word set never contains professional words
  const set = (await api('POST', '/api/words/sets/today', { today: TODAY })).body.set;
  assert.ok(set.words.every((w) => !WORD_BY_ID.get(w.id).track));

  // track quiz: wrong length rejected, correct answers saved
  const tq = trackQuiz(TRACKS.find((t) => t.id === 'tech'));
  assert.equal((await api('POST', '/api/career/tracks/tech/quiz', { answers: [0] })).body.error, 'answer_all_questions');
  const tres = (await api('POST', '/api/career/tracks/tech/quiz', { answers: tq.map((x) => x.answer), today: TODAY })).body;
  assert.equal(tres.score, 100);
  assert.equal(tres.progress.completed, true);

  // unit quiz: 50% → not completed; then 100% → completed (best score kept)
  const uq = unitQuiz(UNITS.find((u) => u.id === 'meetings'));
  const half = uq.map((x, i) => (i % 2 ? x.answer : (x.answer + 1) % x.options.length));
  const r1 = (await api('POST', '/api/career/units/meetings/quiz', { answers: half, today: TODAY })).body;
  assert.equal(r1.passed, false);
  const r2 = (await api('POST', '/api/career/units/meetings/quiz', { answers: uq.map((x) => x.answer), today: TODAY })).body;
  assert.equal(r2.passed, true);
  assert.equal(r2.progress.attempts, 2);
  const r3 = (await api('POST', '/api/career/units/meetings/quiz', { answers: half, today: TODAY })).body;
  assert.equal(r3.progress.bestScore, 100);
  assert.equal(r3.progress.completed, true);

  // writing: validation, rule checks + AI feedback, saved
  assert.equal((await api('POST', '/api/career/writing', { taskId: 'nope', text: 'hello there' })).body.error, 'invalid_task');
  assert.equal((await api('POST', '/api/career/writing', { taskId: 'day-off', text: 'hi' })).body.error, 'email_too_short');
  assert.equal((await api('POST', '/api/career/writing', { taskId: 'day-off', text: 'a'.repeat(2001) })).body.error, 'email_too_long');
  const text = 'Dear Mr. Lee,\nI am writing to ask for a day off on Thursday. My son is sick and i need to stay home with him.\nThank you for your help.\nBest regards,\nAhmed';
  const w = await api('POST', '/api/career/writing', { taskId: 'day-off', text, today: TODAY });
  assert.equal(w.status, 201);
  assert.equal(w.body.writing.ai.score, 80);
  assert.equal(w.body.writing.ai.mistakes[0].right, 'I');
  assert.ok(w.body.writing.checks.find((c) => c.id === 'capitals').ok === false);
  assert.equal(aiCalls.at(-1).text, text);
  const unit = (await api('GET', '/api/career/units/emails')).body;
  assert.equal(unit.writings.length, 1);
  assert.equal(unit.writings[0].text, text);

  ov = (await api('GET', `/api/career?today=${TODAY}`)).body;
  assert.equal(ov.current, 'tech');
  assert.equal(ov.summary.unitsDone, 1);
  assert.equal(ov.summary.trackWordsSaved, 12);
  assert.equal(ov.summary.next.id, 'colleagues');
  assert.equal(ov.tracks.find((t) => t.id === 'tech').quiz.completed, true);

  // another learner sees none of it
  const other = await learner();
  const ov2 = (await other('GET', `/api/career?today=${TODAY}`)).body;
  assert.equal(ov2.current, 'general');
  assert.equal(ov2.summary.unitsDone, 0);
  assert.equal(ov2.tracks.find((t) => t.id === 'tech').wordsSaved, 0);
  assert.equal((await other('GET', '/api/career/units/emails')).body.writings.length, 0);
});

// ---------------- smart coach ----------------
const baseInput = { examSkills: {}, examOveralls: [], videoScores: [], reviews: { total: 0, wrong: 0 }, forgotten: 0, due: 0, tutor: { minutes7: 60, sessions7: 3, pron: null }, difficulty: 0, changedDate: '2026-01-01', today: '2026-02-01' };

test('coach assessment: weak skills get more practice, forgetting lowers new words, difficulty moves gradually', () => {
  // weak listening → listening task first in the plan
  let a = assess({ ...baseInput, examSkills: { listening: 40, conversation: 80, pronunciation: 80, vocabulary: 80 }, videoScores: [{ pct: 50, level: 'beginner' }] });
  assert.equal(a.skills.listening.status, 'weak');
  let plan = buildPlan(a, { hasPath: true, lessonDoneToday: false, lessonLink: '/lesson/2', due: 0, nextVideo: { id: 'v1', title: {}, level: 'beginner' } });
  assert.equal(plan.items[0].kind, 'listening');
  assert.equal(plan.items[0].minutes, 15);
  assert.equal(plan.items[0].link, '/videos/v1');

  // weak conversation → 20 extra minutes of voice practice
  a = assess({ ...baseInput, examSkills: { listening: 80, conversation: 45, pronunciation: 50 } });
  assert.equal(a.skills.conversation.status, 'weak');
  plan = buildPlan(a, { hasPath: true, lessonDoneToday: true, due: 0, nextVideo: null });
  assert.deepEqual(plan.items.map((x) => [x.kind, x.minutes]), [['voice', 20]]);

  // forgetting words → review first, and only 5 new words per day
  a = assess({ ...baseInput, reviews: { total: 20, wrong: 10 }, forgotten: 10, due: 14 });
  assert.equal(a.skills.memory.status, 'weak');
  assert.equal(a.wordsCap, 5);
  plan = buildPlan(a, { hasPath: true, lessonDoneToday: true, due: 14, nextVideo: null });
  assert.equal(plan.items[0].kind, 'review');
  assert.equal(plan.items[0].minutes, 15);
  assert.equal(assess({ ...baseInput, reviews: { total: 20, wrong: 1 } }).wordsCap, null);

  // strong results → one step harder; not again within 7 days; weak → one step easier
  const strong = { ...baseInput, examOveralls: [92], examSkills: { listening: 90, conversation: 90, pronunciation: 88, vocabulary: 95 }, videoScores: [{ pct: 100, level: 'beginner' }], reviews: { total: 20, wrong: 1 } };
  a = assess(strong);
  assert.equal(a.change, 'up');
  assert.equal(a.difficulty, 1);
  assert.equal(assess({ ...strong, difficulty: 1, changedDate: '2026-01-29' }).change, null, 'waits a week before the next step');
  assert.equal(assess({ ...baseInput, difficulty: 2, examOveralls: [35], examSkills: { listening: 30, conversation: 40 } }).change, 'down');
  assert.equal(assess({ ...baseInput }).change, null, 'no evidence → no change');
});

test('coach API: plan on the dashboard, difficulty raises the video level, forgetting caps new words', async () => {
  const api = await learner();
  const uid = db.prepare('SELECT id FROM users ORDER BY id DESC LIMIT 1').get().id;
  let dash = (await api('GET', `/api/dashboard?today=${TODAY}`)).body;
  assert.equal(dash.coach.difficulty.level, 'beginner');
  assert.ok(dash.coach.plan.some((x) => x.kind === 'lesson'));
  assert.ok(dash.coach.plan.some((x) => x.kind === 'listening'), 'no listening data yet → listening suggested');
  assert.equal(dash.career.track.id, 'general');
  assert.equal((await api('GET', `/api/videos?today=${TODAY}`)).body.recommendedLevel, 'beginner');

  // forgetting: many wrong reviews → today's new word set shrinks to 5
  const set = (await api('POST', '/api/words/sets/today', { today: TODAY })).body.set;
  assert.equal(set.words.length, 6);
  const ins = db.prepare('INSERT INTO review_log (user_id, word_id, study_date, correct, kind) VALUES (?, ?, ?, ?, ?)');
  for (let i = 0; i < 12; i++) ins.run(uid, 'hello', TODAY, i % 3 ? 0 : 1, 'review');
  const sum = (await api('GET', `/api/words/summary?today=${TODAY}`)).body;
  assert.equal(sum.wordsPerDay, 6, 'own setting unchanged');
  assert.equal(sum.wordsToday, 5, 'coach lowers new words while forgetting');
  dash = (await api('GET', `/api/dashboard?today=${TODAY}`)).body;
  assert.equal(dash.coach.skills.memory.status, 'weak');
  assert.equal(dash.coach.wordsCap, 5);

  // strong results a week later → difficulty steps up and the recommended video level follows
  db.prepare("UPDATE coach_state SET changed_date = '2020-01-01' WHERE user_id = ?").run(uid);
  db.prepare('DELETE FROM review_log WHERE user_id = ?').run(uid);
  for (let i = 0; i < 12; i++) ins.run(uid, 'hello', TODAY, 1, 'review');
  const report = JSON.stringify({ sections: [{ skill: 'listening', score: 95, assessed: true }, { skill: 'conversation', score: 90, assessed: true }, { skill: 'pronunciation', score: 90, assessed: true }, { skill: 'vocabulary', score: 95, assessed: true }] });
  db.prepare("INSERT INTO exams (user_id, type, status, created_date, completed_date, stage_index, items, overall, passed, report) VALUES (?, 'weekly', 'completed', ?, ?, 0, '[]', 93, 1, ?)").run(uid, TODAY, TODAY, report);
  db.prepare("UPDATE user_words SET last_result = 1 WHERE user_id = ?").run(uid);
  dash = (await api('GET', `/api/dashboard?today=${TODAY}`)).body;
  assert.equal(dash.coach.difficulty.level, 'elementary');
  assert.equal(dash.coach.difficulty.changedNow, 'up');
  assert.equal(dash.coach.history.at(-1).change, 'up');
  assert.equal((await api('GET', `/api/videos?today=${TODAY}`)).body.recommendedLevel, 'elementary');
  // the step is saved: asking again does not jump a second level
  dash = (await api('GET', `/api/dashboard?today=${TODAY}`)).body;
  assert.equal(dash.coach.difficulty.level, 'elementary');
  assert.equal(dash.coach.difficulty.changedNow, null);
});
