import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createVocab, schedule, newCard, statusOf, makeQuestion, setQuiz, parseQid, addDays } from '../../src/main/vocab';
import { WORDS, WORD_BY_EN, WORD_BY_ID } from '../../src/main/data/wordBank';
import { getDay, COURSE_DAYS } from '../../src/main/data/course';

function setup() {
  const db = openDb(':memory:');
  let day = '2026-03-01';
  const acc = createAccounts(db);
  const vocab = createVocab(db, { today: () => day });
  const { userId } = acc.register({ name: 'Ahmed', email: 'v@t.io', password: 'password1' });
  acc.submitPlacement(userId, {});
  return { db, acc, vocab, userId, setDay: (d: string) => { day = d; }, today: () => day };
}

test('word bank: 119 general words in 6 topics + 48 professional words (4 tracks), unique, complete, every lesson word included', () => {
  assert.equal(WORDS.length, 167);
  assert.equal(WORDS.filter((w) => !w.track).length, 119);
  assert.equal(WORDS.filter((w) => w.track && w.topic === 'work').length, 48);
  assert.equal(new Set(WORDS.map((w) => w.id)).size, WORDS.length);
  for (const w of WORDS) for (const k of ['en', 'ar', 'ipa', 'say', 'example', 'exampleAr'] as const) assert.ok(w[k], `${w.id}.${k}`);
  for (let n = 1; n <= COURSE_DAYS; n++) for (const v of getDay(n)!.vocabulary) assert.ok(WORD_BY_EN.has(v.en.toLowerCase()), `day ${n}: ${v.en}`);
});

test('spaced repetition: 1 → 3 → ×ease days; wrong = due today, ease down; mastered at 21 days', () => {
  const d = '2026-01-01';
  let c = schedule(newCard(), true, d);
  assert.deepEqual([c.interval_days, c.due_date], [1, '2026-01-02']);
  c = schedule(c, true, '2026-01-02'); assert.equal(c.interval_days, 3);
  c = schedule(c, true, '2026-01-05'); assert.equal(c.interval_days, 8);
  const w = schedule(c, false, '2026-01-13');
  assert.deepEqual([w.interval_days, w.due_date, w.lapses, w.ease], [0, '2026-01-13', 1, 2.45]);
  assert.equal(statusOf(w, '2026-01-13'), 'forgotten');
  assert.equal(schedule(w, true, '2026-01-13').interval_days, 1, 'relearning restarts at 1 day');
  let m = newCard(); let day = d;
  for (let i = 0; i < 6; i++) { m = schedule(m, true, day); day = addDays(day, m.interval_days); }
  assert.equal(statusOf(m, d), 'mastered');
});

test('questions: 4 distinct options, stable for the same seed, gap falls back to reverse', () => {
  for (const w of WORDS) for (const t of ['meaning', 'listen', 'reverse', 'gap']) {
    const q = makeQuestion(w, t, 's');
    assert.equal(new Set(q.options).size, 4, `${w.id} ${t}`);
    assert.deepEqual(makeQuestion(w, t, 's'), q);
    assert.deepEqual(parseQid(q.qid), { wordId: w.id, type: q.type, seed: 's' });
  }
  assert.equal(setQuiz(1, ['hello', 'hi']).length, 4);
});

test('daily set → quiz (checked in the main process) → notebook; one new set per day; per-day setting', () => {
  const { vocab, userId, setDay } = setup();
  assert.throws(() => vocab.setWordsPerDay(userId, 9), /invalid_words_per_day/);
  vocab.setWordsPerDay(userId, 5);
  const { set } = vocab.todaySet(userId);
  assert.equal(set.words.length, 5);
  assert.equal(set.words[0].id, 'hello');
  assert.equal(vocab.todaySet(userId).set.id, set.id, 'same set until finished');
  const qs = vocab.quiz(userId, set.id);
  assert.equal(qs.length, 10);
  assert.ok(qs.every((q) => !('answer' in q)));
  assert.throws(() => vocab.submitQuiz(userId, set.id, [0]), /answer_all_questions/);
  const key = setQuiz(set.id, set.words.map((w) => w.id));
  const answers = key.map((q, i) => (q.wordId === set.words[0].id && i === key.findIndex((x) => x.wordId === set.words[0].id) ? (q.answer + 1) % 4 : q.answer));
  const r = vocab.submitQuiz(userId, set.id, answers);
  assert.equal(r.result.score, 9);
  assert.equal(r.result.perWord.find((p) => p.id === set.words[0].id)!.correct, false);
  assert.equal(r.summary.learned, 5);
  assert.equal(r.summary.forgotten, 1);
  assert.equal(r.summary.dueToday, 1, 'the missed word comes back today');
  assert.throws(() => vocab.submitQuiz(userId, set.id, answers), /set_already_completed/);
  assert.equal(vocab.todaySet(userId).doneToday, true);
  assert.equal(vocab.summary(userId).todaySet.status, 'done');
  setDay('2026-03-02');
  const s2 = vocab.todaySet(userId).set;
  assert.notEqual(s2.id, set.id);
  assert.ok(s2.words.every((w) => !set.words.some((x) => x.id === w.id)), 'only new words');
});

test('review: weakest first, wrong answer → retry with another type; notebook filters, search, favourites', () => {
  const { vocab, userId, setDay } = setup();
  const { set } = vocab.todaySet(userId);
  const key = setQuiz(set.id, set.words.map((w) => w.id));
  vocab.submitQuiz(userId, set.id, key.map((q) => (q.wordId === 'hi' ? (q.answer + 1) % 4 : q.answer)));
  let rv = vocab.review(userId);
  assert.equal(rv.dueTotal, 1);
  assert.equal(rv.items[0].wordId, 'hi');
  const q = rv.items[0];
  const real = makeQuestion(WORD_BY_ID.get('hi')!, q.type, parseQid(q.qid).seed);
  const wrong = vocab.answerReview(userId, q.qid, (real.answer + 1) % 4);
  assert.equal(wrong.correct, false);
  assert.ok(wrong.retry && wrong.retry.type !== q.type);
  const retryKey = makeQuestion(WORD_BY_ID.get('hi')!, wrong.retry!.type, parseQid(wrong.retry!.qid).seed);
  const ok = vocab.answerReview(userId, wrong.retry!.qid, retryKey.answer);
  assert.equal(ok.correct, true);
  assert.equal(ok.word.state.dueDate, '2026-03-02');
  assert.throws(() => vocab.answerReview(userId, 'zebra~meaning~x', 0), /word_not_in_notebook/);
  // tomorrow: every set word is due
  setDay('2026-03-02');
  rv = vocab.review(userId);
  assert.equal(rv.dueTotal, set.words.length);
  // notebook
  assert.equal(vocab.notebook(userId, {}).counts.all, set.words.length);
  assert.deepEqual(vocab.notebook(userId, { q: 'مرحب' }).words.map((w) => w.id), ['hello']);
  assert.ok(vocab.notebook(userId, { q: 'thank' }).upcoming.some((w) => w.id.startsWith('thank')), 'search also shows words not learned yet');
  assert.equal(vocab.favorite(userId, 'hello', true), true);
  assert.deepEqual(vocab.notebook(userId, { status: 'favorites' }).words.map((w) => w.id), ['hello']);
  assert.throws(() => vocab.favorite(userId, 'zebra', true), /word_not_in_notebook/);
  assert.equal(vocab.word(userId, 'hi').history.length, 3);
});

test('lesson words join the notebook; lesson review answers feed spaced repetition', () => {
  const { db, vocab, userId } = setup();
  db.prepare('INSERT INTO learned_words (user_id, word) VALUES (?, ?), (?, ?)').run(userId, 'hello', userId, 'good morning');
  const s = vocab.summary(userId);
  assert.equal(s.learned, 2);
  const nb = vocab.notebook(userId, {});
  assert.ok(nb.words.every((w) => w.state.source === 'lesson' && w.state.dueDate === '2026-03-02'));
  vocab.recordByEn(userId, 'Hello', false);
  assert.equal(vocab.notebook(userId, { status: 'forgotten' }).words[0].id, 'hello');
  assert.equal(vocab.todaySet(userId).set.words.some((w) => w.id === 'hello'), false, 'known words are not taught again');
});
