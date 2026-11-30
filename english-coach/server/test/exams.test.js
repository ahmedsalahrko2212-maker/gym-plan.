import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { createSpeech } from '../src/tutor/speech.js';
import { buildExam, similarity, SKILLS, COUNTS } from '../src/exams/builder.js';
import { getDay } from '../src/data/starterCourse.js';

let server, base, db;
const azureCalls = [];
// Azure stand-in through createSpeech's fetch hook: returns a pronunciation score of 88
const fakeFetch = async (url, init) => {
  azureCalls.push({ url, headers: init.headers });
  return new Response(JSON.stringify({ RecognitionStatus: 'Success', DisplayText: 'ok', NBest: [{ Display: 'ok', Lexical: 'ok', AccuracyScore: 90, FluencyScore: 85, CompletenessScore: 100, PronScore: 88, Words: [] }] }), { status: 200 });
};

before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db, secret: 't', speech: createSpeech({ key: 'k', fetchImpl: fakeFetch }) });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function client() {
  let cookie = '';
  return async (method, url, body, raw) => {
    const res = await fetch(base + url, {
      method, headers: { 'content-type': raw ? 'audio/wav' : 'application/json', ...(cookie ? { cookie } : {}) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
}
const day = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const itemsOf = (id) => JSON.parse(db.prepare('SELECT items FROM exams WHERE id = ?').get(id).items);
const reviewItems = (id) => JSON.parse(db.prepare('SELECT items FROM exam_reviews WHERE id = ?').get(id).items);
const wav = () => { const b = Buffer.alloc(3000); b.write('RIFF', 0); return b; };

/** Answer every item: `wrongSkills` get a wrong choice; speaking items use the exact sentence (estimate 100) unless skipped. */
async function answerAll(api, id, { wrongSkills = [], skipSpeaking = false } = {}) {
  for (const it of itemsOf(id)) {
    if (it.kind === 'speak') {
      const body = skipSpeaking ? { idx: it.idx, skip: true } : { idx: it.idx, transcript: wrongSkills.includes('pronunciation') ? 'banana' : it.ref };
      assert.equal((await api('POST', `/api/exams/${id}/answer`, body)).status, 200);
    } else {
      const choice = wrongSkills.includes(it.skill) ? (it.answer + 1) % it.options.length : it.answer;
      assert.equal((await api('POST', `/api/exams/${id}/answer`, { idx: it.idx, choice })).status, 200);
    }
  }
}

test('exam builder uses what the learner studied, has every skill, no duplicate options', () => {
  const ctx = { words: [{ id: 'hello', wrong: 2, added: day(-1) }, { id: 'thank-you', wrong: 0, added: day(-1) }, { id: 'nice-to-meet-you', wrong: 0, added: day(-2) }], completedDays: [1], watchedVideos: ['sarah'], firstName: 'Ahmed', sinceDate: day(-7) };
  for (const type of ['weekly', 'monthly']) {
    const items = buildExam(type, ctx, 'seed');
    for (const s of SKILLS) assert.equal(items.filter((x) => x.skill === s).length, COUNTS[type][s], `${type} ${s}`);
    for (const it of items) {
      if (it.kind === 'speak') { assert.ok(it.ref.split(' ').length <= 7); continue; }
      assert.equal(new Set(it.options).size, it.options.length, `${it.kind} options unique`);
      assert.equal(it.options.length, 4, `${it.kind} has 4 options: ${JSON.stringify(it.options)}`);
      assert.ok(it.answer >= 0 && it.answer < it.options.length);
    }
    assert.deepEqual(items.map((x) => x.idx), items.map((_, i) => i));
  }
  const w = buildExam('weekly', ctx, 'seed');
  assert.equal(w.filter((x) => x.skill === 'vocabulary')[0].source.id, 'hello', 'weakest word first');
  const sources = new Set(w.filter((x) => x.source?.type).map((x) => `${x.source.type}:${x.source.day || x.source.id}`));
  assert.ok(sources.has('day:1') && [...sources].some((s) => s === 'video:sarah' || s.startsWith('word:')), [...sources].join(','));
  // conversation: correct reply is the lesson's reply; distractors are not also valid answers
  const conv = w.filter((x) => x.skill === 'conversation');
  const turns = getDay(1).conversation.turns.concat(getDay(2).conversation.turns);
  for (const c of conv) assert.ok(turns.some((t) => t.coach === c.text));
  assert.equal(buildExam('weekly', ctx, 'seed')[3].options.join(), w[3].options.join(), 'deterministic');
  assert.equal(similarity('my name is Ahmed', 'My name is Ahmed.'), 100);
  assert.equal(similarity('my name Ahmed', 'My name is Ahmed.'), 75);
  assert.equal(similarity('', 'hello'), 0);
});

test('weekly exam: schedule, resume, grading, failed skill → personalised review → retake; monthly: comparison + stage promotion', async () => {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'exam@test.com', password: 'secret123' });
  assert.equal((await api('GET', '/api/exams')).body.error, 'placement_required');
  await api('POST', '/api/placement/submit', { answers: {} });

  // day 0: nothing due yet
  let st = (await api('GET', `/api/exams?today=${day(0)}`)).body;
  assert.equal(st.weekly.status, 'locked');
  assert.equal(st.weekly.daysLeft, 7);
  assert.equal(st.monthly.daysLeft, 30);
  assert.equal(st.stage.index, 0);
  assert.equal((await api('POST', '/api/exams', { type: 'weekly', today: day(0) })).body.error, 'exam_not_due');

  // day 7: weekly available
  st = (await api('GET', `/api/exams?today=${day(7)}`)).body;
  assert.equal(st.weekly.status, 'available');
  let r = await api('POST', '/api/exams', { type: 'weekly', today: day(7) });
  assert.equal(r.status, 201);
  const w1 = r.body.examId;
  assert.equal((await api('POST', '/api/exams', { type: 'weekly', today: day(7) })).body.examId, w1, 'continues the open exam');
  let ex = (await api('GET', `/api/exams/${w1}`)).body.exam;
  assert.equal(ex.items.length, 27);
  assert.ok(ex.items.every((it) => !('answer' in it) && !('source' in it)), 'answers never reach the browser');
  assert.equal((await api('POST', `/api/exams/${w1}/answer`, { idx: 0, choice: 9 })).body.error, 'invalid_answer');

  // partial answers are saved (resume) and submit refuses until complete
  await api('POST', `/api/exams/${w1}/answer`, { idx: 0, choice: 0 });
  assert.deepEqual((await api('GET', `/api/exams/${w1}`)).body.exam.answers['0'], { choice: 0 });
  r = await api('POST', `/api/exams/${w1}/submit`, { today: day(7) });
  assert.equal(r.body.error, 'answer_all_questions');
  assert.equal(r.body.missing.length, 26);

  // pronunciation scored by Azure (stand-in) against the target sentence
  const speak = itemsOf(w1).find((x) => x.kind === 'speak');
  r = await api('POST', `/api/exams/${w1}/speech/${speak.idx}`, undefined, wav());
  assert.equal(r.body.saved.score, 88);
  assert.equal(r.body.saved.method, 'azure');
  assert.equal(JSON.parse(Buffer.from(azureCalls.at(-1).headers['Pronunciation-Assessment'], 'base64').toString()).ReferenceText, speak.ref);

  // listening all wrong → fails (skill < 60) even though overall ≥ 70
  await answerAll(api, w1, { wrongSkills: ['listening'] });
  r = await api('POST', `/api/exams/${w1}/submit`, { today: day(7) });
  const rep = r.body.report;
  assert.equal(rep.passed, false, JSON.stringify(rep.sections));
  assert.equal(rep.sections.find((s) => s.skill === 'listening').score, 0);
  assert.equal(rep.sections.find((s) => s.skill === 'vocabulary').score, 100);
  assert.ok(rep.overall >= 70, `overall ${rep.overall}`);
  assert.deepEqual(rep.weaknesses, ['listening']);
  assert.ok(rep.strengths.includes('vocabulary'));
  assert.equal(rep.recommendations[0].skill, 'listening');
  assert.equal(rep.recommendations[0].link, '/videos');
  assert.ok(rep.lessonsToRedo.length >= 1);
  assert.equal(rep.reviews.length, 1);
  assert.equal(rep.reviews[0].skill, 'listening');
  assert.ok(rep.reviews[0].count >= 5);
  assert.equal(rep.comparison, undefined, 'weekly has no monthly comparison');
  assert.equal((await api('POST', `/api/exams/${w1}/submit`, { today: day(7) })).body.error, 'exam_completed');
  ex = (await api('GET', `/api/exams/${w1}`)).body.exam;
  assert.ok('answer' in ex.items[0], 'answers shown after the exam');

  // the failed skill must be reviewed before a retake
  st = (await api('GET', `/api/exams?today=${day(8)}`)).body;
  assert.equal(st.weekly.status, 'review_required');
  assert.equal(st.reviews.length, 1);
  assert.equal((await api('POST', '/api/exams', { type: 'weekly', today: day(8) })).body.error, 'review_required');

  const rid = rep.reviews[0].id;
  const rv = (await api('GET', `/api/exams/reviews/${rid}`)).body.review;
  assert.ok(rv.items.every((it) => !('answer' in it)));
  const ritems = reviewItems(rid);
  // first attempt: everything wrong → not done, answers reset
  for (const it of ritems) {
    const fb = (await api('POST', `/api/exams/reviews/${rid}/answer`, { idx: it.idx, choice: (it.answer + 1) % it.options.length })).body;
    assert.equal(fb.correct, false);
    assert.equal(fb.answer, it.answer, 'immediate feedback in reviews');
  }
  r = (await api('POST', `/api/exams/reviews/${rid}/finish`, { today: day(8) })).body;
  assert.deepEqual([r.score, r.done], [0, false]);
  assert.equal((await api('POST', `/api/exams/reviews/${rid}/finish`, { today: day(8) })).body.error, 'answer_all_questions');
  for (const it of ritems) await api('POST', `/api/exams/reviews/${rid}/answer`, { idx: it.idx, choice: it.answer });
  r = (await api('POST', `/api/exams/reviews/${rid}/finish`, { today: day(8) })).body;
  assert.deepEqual([r.score, r.done], [100, true]);

  // retake now available; passing it
  st = (await api('GET', `/api/exams?today=${day(8)}`)).body;
  assert.equal(st.weekly.status, 'retake_available');
  const w1b = (await api('POST', '/api/exams', { type: 'weekly', today: day(8) })).body.examId;
  await answerAll(api, w1b, { skipSpeaking: true });
  r = (await api('POST', `/api/exams/${w1b}/submit`, { today: day(8) })).body.report;
  assert.equal(r.passed, true);
  assert.deepEqual(r.notAssessed, ['pronunciation'], 'skipped speaking is "not assessed", not failed');
  assert.equal(r.overall, 100);

  // the weekly cycle follows the original exam date: next one on day 14
  st = (await api('GET', `/api/exams?today=${day(9)}`)).body;
  assert.equal(st.weekly.status, 'locked');
  assert.equal(st.weekly.dueDate, day(14));
  assert.equal(st.history.length, 2);
  assert.equal(st.history[0].retake, true);

  // ---- monthly (day 30): all correct → passed → next stage ----
  st = (await api('GET', `/api/exams?today=${day(30)}`)).body;
  assert.equal(st.monthly.status, 'available');
  const m1 = (await api('POST', '/api/exams', { type: 'monthly', today: day(30) })).body.examId;
  assert.equal(itemsOf(m1).length, 43);
  await answerAll(api, m1);
  r = (await api('POST', `/api/exams/${m1}/submit`, { today: day(30) })).body.report;
  assert.equal(r.passed, true);
  assert.equal(r.comparison.previous, null, 'first monthly: nothing to compare yet');
  assert.ok(r.development.listening && r.development.conversation && r.development.pronunciation);
  assert.equal(r.development.listening.examNow, 100);
  assert.equal(r.development.listening.weeklyAvg, 50, "this month's weekly listening scores: 0 and 100");
  assert.equal(r.development.listening.examBefore, null, 'no exams in the month before');
  assert.equal(r.promotion.from.index, 0);
  assert.equal(r.promotion.to.index, 1);
  st = (await api('GET', `/api/exams?today=${day(30)}`)).body;
  assert.equal(st.stage.index, 1);
  assert.equal((await api('GET', `/api/dashboard?today=${day(30)}`)).body.path.currentStageIndex, 1);

  // ---- monthly (day 60): weaker → compared with last month, NOT promoted ----
  const m2 = (await api('POST', '/api/exams', { type: 'monthly', today: day(60) })).body.examId;
  await answerAll(api, m2, { wrongSkills: ['conversation', 'pronunciation'] });
  r = (await api('POST', `/api/exams/${m2}/submit`, { today: day(60) })).body.report;
  assert.equal(r.passed, false);
  assert.equal(r.comparison.previous.id, m1);
  assert.equal(r.comparison.overallDelta, r.overall - 100);
  assert.equal(r.comparison.skills.find((s) => s.skill === 'conversation').delta, -100);
  assert.equal(r.comparison.skills.find((s) => s.skill === 'vocabulary').delta, 0);
  assert.equal(r.promotion, null);
  assert.deepEqual(r.notReadyBecause.sort(), ['conversation', 'overall', 'pronunciation'].sort());
  assert.equal(r.reviews.length, 2);
  assert.equal((await api('GET', `/api/exams?today=${day(60)}`)).body.stage.index, 1, 'stays on the same stage');

  // dashboard summary
  const dash = (await api('GET', `/api/dashboard?today=${day(61)}`)).body.exams;
  assert.equal(dash.pendingReviews, 2);
  assert.equal(dash.monthly.status, 'review_required');
});

test('finishing daily lessons no longer moves the learner to the next stage', async () => {
  // recordLesson used to bump the stage after N lessons; now only the monthly exam does it
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Sara', email: 'nostage@test.com', password: 'secret123' });
  await api('POST', '/api/placement/submit', { answers: {} });
  const uid = db.prepare("SELECT id FROM users WHERE email = 'nostage@test.com'").get().id;
  const ins = db.prepare('INSERT INTO lesson_completions (user_id, stage_index, lesson_no, study_date) VALUES (?, 0, ?, ?)');
  for (let i = 1; i <= 25; i++) ins.run(uid, i, day(0));
  assert.equal((await api('GET', '/api/dashboard')).body.path.currentStageIndex, 0);
});
