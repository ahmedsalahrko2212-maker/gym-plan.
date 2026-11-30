import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { WORDS, WORD_BY_EN, TOPICS } from '../src/data/wordBank.js';
import { getDay } from '../src/data/starterCourse.js';
import { schedule, newCard, statusOf, makeQuestion, addDays, MASTERED_DAYS } from '../src/vocab.js';

let server, base;
before(async () => {
  const app = createApp({ db: openDb(':memory:'), secret: 't' });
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
async function newUser(email) {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Ahmed', email, password: 'secret123' });
  await api('POST', '/api/placement/submit', { answers: {} });
  return api;
}
/** Answer a question we only know by qid: rebuild it locally (tests know the bank). */
function correctIndex(question) {
  const [wordId, type, ...seed] = question.qid.split('~');
  return makeQuestion(WORDS.find((w) => w.id === wordId), type, seed.join('~')).answer;
}

// ---------------- word bank ----------------
test('word bank: complete entries, unique ids, all topics, every lesson word included', () => {
  assert.ok(WORDS.length >= 100, `bank has ${WORDS.length} words`);
  assert.equal(new Set(WORDS.map((w) => w.id)).size, WORDS.length);
  for (const w of WORDS) {
    for (const k of ['en', 'ar', 'ipa', 'say', 'pos', 'example', 'exampleAr']) assert.ok(w[k], `${w.en}.${k}`);
    assert.ok(w.situation.ar && w.situation.en, `${w.en} situation`);
    assert.match(w.ipa, /^\/.+\/$/, `${w.en} ipa`);
    assert.ok(TOPICS.some((t) => t.id === w.topic));
  }
  for (const t of TOPICS) assert.ok(WORDS.filter((w) => w.topic === t.id).length >= 10, `topic ${t.id}`);
  for (let d = 1; d <= 7; d++) {
    for (const v of getDay(d).vocabulary) assert.ok(WORD_BY_EN.get(v.en.toLowerCase()), `lesson ${d} word "${v.en}" missing from bank`);
  }
});

test('questions: 4 distinct options, correct answer present, gap blanks the word', () => {
  for (const w of WORDS) {
    for (const type of ['meaning', 'listen', 'reverse', 'gap']) {
      const q = makeQuestion(w, type, 'x');
      assert.equal(q.options.length, 4, `${w.en} ${type}`);
      assert.equal(new Set(q.options).size, 4, `${w.en} ${type} duplicate options`);
      assert.ok(q.answer >= 0);
      if (q.type === 'gap') assert.ok(q.sentence.includes('_____'));
      assert.deepEqual(makeQuestion(w, type, 'x'), q, 'deterministic');
    }
  }
});

// ---------------- spaced repetition ----------------
test('SRS: intervals grow when correct, reset when wrong, mastered after 21+ days', () => {
  let c = newCard();
  let day = '2026-01-01';
  const intervals = [];
  for (let i = 0; i < 6; i++) { c = schedule(c, true, day); intervals.push(c.interval_days); day = c.due_date; }
  assert.deepEqual(intervals.slice(0, 2), [1, 3]);
  assert.ok(intervals.every((v, i) => i === 0 || v > intervals[i - 1]), `growing: ${intervals}`);
  assert.equal(statusOf(c, day), c.interval_days >= MASTERED_DAYS ? 'mastered' : 'due');
  assert.ok(c.interval_days >= MASTERED_DAYS);

  const before = c.ease;
  c = schedule(c, false, day);
  assert.equal(c.interval_days, 0);
  assert.equal(c.due_date, day, 'wrong answer → due again today');
  assert.equal(c.lapses, 1);
  assert.ok(c.ease < before);
  assert.equal(statusOf(c, day), 'forgotten');
  c = schedule(c, true, day);
  assert.equal(c.interval_days, 1, 'relearned → tomorrow');
  assert.equal(statusOf(c, addDays(day, 1)), 'due');
});

test('SRS: a word answered wrong comes back more often than a word answered right', () => {
  let good = newCard(); let weak = newCard();
  let seenGood = 0; let seenWeak = 0;
  let day = '2026-01-01';
  let k = 0;
  for (let i = 0; i < 60; i++) {
    if (good.due_date === null || good.due_date <= day) { good = schedule(good, true, day); seenGood++; }
    if (weak.due_date === null || weak.due_date <= day) { weak = schedule(weak, (k++ % 3) !== 0, day); seenWeak++; } // wrong every 3rd time
    day = addDays(day, 1);
  }
  assert.ok(seenWeak > seenGood * 2, `weak ${seenWeak} vs good ${seenGood}`);
});

// ---------------- API ----------------
test('daily word set → quiz → notebook → review → favorites/search/filters', async () => {
  const api = await newUser('vocab@test.com');
  const today = '2026-03-01';

  let s = (await api('GET', `/api/words/summary?today=${today}`)).body;
  assert.equal(s.learned, 0);
  assert.equal(s.todaySet.status, 'new');
  assert.equal(s.wordsPerDay, 6);
  assert.equal((await api('PUT', '/api/words/settings', { wordsPerDay: 9 })).status, 400);
  assert.equal((await api('PUT', '/api/words/settings', { wordsPerDay: 7 })).body.wordsPerDay, 7);

  // Create today's set: 7 words, starting with greetings
  let r = await api('POST', '/api/words/sets/today', { today });
  assert.equal(r.status, 201);
  const set = r.body.set;
  assert.equal(set.words.length, 7);
  assert.equal(set.words[0].en, 'hello');
  assert.equal(set.topic.id, 'greetings');
  for (const w of set.words) assert.ok(w.ipa && w.example && w.exampleAr && w.situation.ar);
  // Calling again returns the same unfinished set
  assert.equal((await api('POST', '/api/words/sets/today', { today })).body.set.id, set.id);

  // Quiz: 2 questions per word, answers hidden
  const quiz = (await api('GET', `/api/words/sets/${set.id}/quiz`)).body.questions;
  assert.equal(quiz.length, 14);
  assert.ok(quiz.every((q) => !('answer' in q)));
  assert.equal((await api('POST', `/api/words/sets/${set.id}/quiz`, { today, answers: [0] })).status, 400);
  // Answer everything right except both questions of the first word
  const firstWord = set.words[0].id;
  const answers = quiz.map((q) => (q.wordId === firstWord ? (correctIndex(q) + 1) % 4 : correctIndex(q)));
  r = await api('POST', `/api/words/sets/${set.id}/quiz`, { today, answers });
  assert.equal(r.status, 200);
  assert.equal(r.body.result.score, 12);
  assert.equal(r.body.result.perWord.find((p) => p.id === firstWord).correct, false);
  assert.equal(r.body.summary.learned, 7);
  assert.equal(r.body.summary.forgotten, 1);
  assert.equal(r.body.summary.dueToday, 1, 'only the missed word is due today');
  assert.equal((await api('POST', `/api/words/sets/${set.id}/quiz`, { today, answers })).status, 409);

  // One new set per day
  r = await api('POST', '/api/words/sets/today', { today });
  assert.equal(r.body.doneToday, true);
  assert.equal((await api('GET', `/api/words/summary?today=${today}`)).body.todaySet.status, 'done');

  // Review today: just the missed word. Wrong → retry question; then right.
  let rv = (await api('GET', `/api/words/review?today=${today}`)).body;
  assert.equal(rv.items.length, 1);
  assert.equal(rv.items[0].wordId, firstWord);
  assert.ok(!('answer' in rv.items[0]));
  let a = await api('POST', '/api/words/review', { today, qid: rv.items[0].qid, answer: (correctIndex(rv.items[0]) + 1) % 4 });
  assert.equal(a.body.correct, false);
  assert.ok(a.body.retry);
  assert.equal(a.body.word.state.status, 'forgotten');
  a = await api('POST', '/api/words/review', { today, qid: a.body.retry.qid, answer: correctIndex(a.body.retry) });
  assert.equal(a.body.correct, true);
  assert.equal(a.body.word.state.dueDate, addDays(today, 1));
  assert.equal((await api('GET', `/api/words/review?today=${today}`)).body.items.length, 0);
  // Can't review words that aren't in the notebook
  assert.equal((await api('POST', '/api/words/review', { today, qid: 'water~meaning~x', answer: 0 })).status, 404);

  // Tomorrow everything is due; the word with mistakes is first
  const tomorrow = addDays(today, 1);
  rv = (await api('GET', `/api/words/review?today=${tomorrow}`)).body;
  assert.equal(rv.items.length, 7);

  // Notebook: search (English & Arabic), topic, status, favorites
  let nb = (await api('GET', `/api/words/notebook?today=${today}`)).body;
  assert.equal(nb.counts.all, 7);
  nb = (await api('GET', `/api/words/notebook?today=${today}&q=morn`)).body;
  assert.deepEqual(nb.words.map((w) => w.en), ['good morning']);
  nb = (await api('GET', `/api/words/notebook?today=${today}&q=${encodeURIComponent('تصبح')}`)).body;
  assert.deepEqual(nb.words.map((w) => w.en), ['good night']);
  nb = (await api('GET', `/api/words/notebook?today=${today}&q=coffee`)).body;
  assert.equal(nb.words.length, 0);
  assert.equal(nb.upcoming[0].en, 'coffee', 'search also finds words not learned yet');
  assert.equal((await api('GET', `/api/words/notebook?today=${today}&topic=verbs`)).body.words.length, 0);
  assert.equal((await api('GET', `/api/words/notebook?today=${today}&topic=greetings`)).body.words.length, 7);

  assert.equal((await api('POST', '/api/words/word/hi/favorite', { favorite: true })).body.favorite, true);
  assert.equal((await api('POST', '/api/words/word/coffee/favorite', { favorite: true })).status, 404);
  nb = (await api('GET', `/api/words/notebook?today=${today}&status=favorites`)).body;
  assert.deepEqual(nb.words.map((w) => w.en), ['hi']);

  const detail = (await api('GET', `/api/words/word/${firstWord}?today=${today}`)).body;
  assert.equal(detail.word.state.wrong, 2); // set quiz (1 per word) + 1 review mistake
  assert.equal(detail.word.state.correct, 1);
  assert.ok(detail.history.length >= 3);

  // Next day: a new set with the next words in the bank
  r = await api('POST', '/api/words/sets/today', { today: tomorrow });
  assert.equal(r.status, 201);
  assert.equal(r.body.set.setNo, 2);
  assert.ok(!r.body.set.words.some((w) => set.words.some((x) => x.id === w.id)));

  // Dashboard sees the vocabulary numbers
  const dash = (await api('GET', `/api/dashboard?today=${tomorrow}`)).body;
  assert.equal(dash.wordsLearned, 7);
  assert.equal(dash.words.dueToday, 7);
});

test('notebook data is private to each user', async () => {
  const api = await newUser('other-vocab@test.com');
  const nb = (await api('GET', '/api/words/notebook?today=2026-03-01')).body;
  assert.equal(nb.counts.all, 0);
});
