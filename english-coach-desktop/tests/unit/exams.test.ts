import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createVocab } from '../../src/main/vocab';
import { createExams, addDays } from '../../src/main/exams/exams';
import { buildExam, COUNTS, similarity, publicItem } from '../../src/main/exams/builder';
import { WORDS } from '../../src/main/data/wordBank';
import { STAGES } from '../../src/main/data/curriculum';

type Item = { idx: number; skill: string; kind: string; answer?: number; options?: string[] };
function setup(speech: { enabled: boolean; score?: number } = { enabled: false }) {
  const db = openDb(':memory:');
  let today = '';
  const acc = createAccounts(db);
  const vocab = createVocab(db, { today: () => today });
  const calls: string[] = [];
  const getSpeech = () => ({
    enabled: speech.enabled,
    async recognize(_wav: Buffer, o?: { referenceText?: string }) { calls.push(o?.referenceText ?? ''); return { text: o?.referenceText ?? '', pronunciation: { pronScore: speech.score ?? 85, accuracy: speech.score ?? 85, words: [{ word: 'hello', accuracy: 40.4 }] } }; },
  });
  const exams = createExams(db, { today: () => today, getSpeech });
  const { userId } = acc.register({ name: 'Ahmed Salah', email: 'ex@t.io', password: 'password1' });
  acc.submitPlacement(userId, {});
  const start = String((db.prepare('SELECT created_at FROM learning_paths WHERE user_id = ?').get(userId) as { created_at: string }).created_at).slice(0, 10);
  today = start;
  return { db, acc, vocab, exams, userId, start, setToday: (d: string) => { today = d; }, calls };
}
/** Full items with answers, read from the database (what the main process grades against). */
const fullItems = (db: ReturnType<typeof openDb>, id: number) => JSON.parse(String((db.prepare('SELECT items FROM exams WHERE id = ?').get(id) as { items: string }).items)) as Item[];
const wav = () => { const b = new Uint8Array(2000); b.set([82, 73, 70, 70]); return b; };

test('builder: 27 weekly / 43 monthly items over six skills, deterministic, answers hidden from the UI', () => {
  const ctx = { words: WORDS.slice(0, 12).map((w, i) => ({ id: w.id, wrong: i === 5 ? 3 : 0, added: '2026-04-01' })), completedDays: [1, 2, 3], watchedVideos: ['sarah'], firstName: 'Ahmed' };
  const w = buildExam('weekly', ctx, 's1');
  assert.equal(w.length, Object.values(COUNTS.weekly).reduce((a, b) => a + b, 0));
  assert.equal(buildExam('monthly', ctx, 's1').length, 43);
  assert.deepEqual(buildExam('weekly', ctx, 's1'), w, 'same seed → same exam');
  for (const s of Object.keys(COUNTS.weekly)) assert.equal(w.filter((x) => x.skill === s).length, COUNTS.weekly[s as 'listening'], s);
  for (const it of w) {
    if (it.kind === 'speak') { assert.ok(it.ref); continue; }
    assert.ok(it.options!.length >= 2 && it.answer! >= 0 && it.answer! < it.options!.length, `${it.kind} ${it.idx}`);
    assert.equal(new Set(it.options).size, it.options!.length, `distinct options ${it.kind}`);
    assert.ok(!('answer' in publicItem(it)) && !('source' in publicItem(it)));
  }
  assert.equal(w.find((x) => x.skill === 'vocabulary')!.source!.type === 'word' && (w.find((x) => x.skill === 'vocabulary')!.source as { id: string }).id, WORDS[5].id, 'weakest word first');
  assert.equal(similarity('my name is ahmed', 'My name is Ahmed.'), 100);
  assert.equal(similarity('name ahmed', 'My name is Ahmed.'), 50);
});

test('schedule: weekly after 7 days, monthly after 30; answers saved as you go; must answer all; graded in the main process', async () => {
  const { exams, userId, start, setToday, db } = setup();
  let o = exams.overview(userId);
  assert.equal(o.weekly.status, 'locked');
  assert.equal(o.weekly.daysLeft, 7);
  assert.equal(o.monthly.daysLeft, 30);
  assert.throws(() => exams.start(userId, 'weekly'), /exam_not_due/);
  assert.throws(() => exams.start(userId, 'yearly'), /invalid_exam_type/);
  setToday(addDays(start, 7));
  assert.equal(exams.overview(userId).weekly.status, 'available');
  const { examId } = exams.start(userId, 'weekly');
  assert.deepEqual(exams.start(userId, 'weekly'), { examId }, 'resumes the open exam');
  const dto = exams.get(userId, examId);
  assert.equal(dto.items.length, 27);
  assert.ok(dto.items.every((it) => it.answer === undefined), 'no answers in the UI before submitting');
  assert.equal(dto.speech, 'local');
  const items = fullItems(db, examId);
  assert.throws(() => exams.answer(userId, examId, 0, { choice: 99 }), /invalid_answer/);
  const speak = items.find((x) => x.kind === 'speak')!;
  await assert.rejects(exams.speak(userId, examId, speak.idx, wav()), /speech_not_configured/);
  assert.throws(() => exams.answer(userId, examId, speak.idx, { score: 100 }), /invalid_answer/, 'a score is never accepted from the UI');
  // all correct, pronunciation skipped (no Azure)
  for (const it of items.slice(0, 10)) exams.answer(userId, examId, it.idx, it.kind === 'speak' ? { skip: true } : { choice: it.answer });
  assert.throws(() => exams.submit(userId, examId), /answer_all_questions/);
  assert.equal(Object.keys(exams.get(userId, examId).answers).length, 10, 'answers kept');
  for (const it of items.slice(10)) exams.answer(userId, examId, it.idx, it.kind === 'speak' ? { skip: true } : { choice: it.answer });
  const { report } = exams.submit(userId, examId);
  assert.equal(report.overall, 100);
  assert.equal(report.passed, true);
  assert.deepEqual(report.notAssessed, ['pronunciation']);
  assert.equal(report.reviews.length, 0);
  assert.throws(() => exams.answer(userId, examId, 0, { choice: 0 }), /exam_completed/);
  assert.equal(exams.get(userId, examId).items[0].answer, items[0].answer, 'answers shown after submitting');
  o = exams.overview(userId);
  assert.equal(o.weekly.status, 'locked');
  assert.equal(o.weekly.dueDate, addDays(start, 14));
  assert.equal(o.history[0].overall, 100);
});

test('failing: weak skills → personalised reviews (≥80%), missed words due today, retake unlocked once', async () => {
  const { exams, vocab, userId, start, setToday, db } = setup({ enabled: true, score: 90 });
  vocab.todaySet(userId); // put the first daily word set in the notebook
  setToday(addDays(start, 7));
  const { examId } = exams.start(userId, 'weekly');
  const items = fullItems(db, examId);
  // wrong in listening + vocabulary, right elsewhere; pronunciation recorded (Azure stand-in)
  for (const it of items) {
    if (it.kind === 'speak') { await exams.speak(userId, examId, it.idx, wav()); continue; }
    const wrong = it.skill === 'listening' || it.skill === 'vocabulary';
    exams.answer(userId, examId, it.idx, { choice: wrong ? (it.answer! + 1) % it.options!.length : it.answer });
  }
  const saved = exams.get(userId, examId).answers[items.find((x) => x.kind === 'speak')!.idx];
  assert.equal(saved.score, 90);
  assert.equal(saved.method, 'azure');
  const { report } = exams.submit(userId, examId);
  assert.equal(report.passed, false);
  assert.deepEqual(report.weaknesses, ['listening', 'vocabulary']);
  assert.equal(report.sections.find((s) => s.skill === 'pronunciation')!.score, 90);
  assert.ok(report.recommendations.some((r) => r.skill === 'listening' && r.link === '/videos'));
  assert.ok(report.missedWords.length > 0);
  assert.equal(report.reviews.length, 2);
  const due = vocab.summary(userId).dueToday;
  assert.ok(due >= report.missedWords.filter((w) => vocab.inNotebook(userId, w.id)).length, 'missed notebook words are due today');
  let o = exams.overview(userId);
  assert.equal(o.weekly.status, 'review_required');
  assert.equal(o.weekly.pendingReviews, 2);
  assert.throws(() => exams.start(userId, 'weekly'), /review_required/);
  // do each review: once wrong (cleared, try again), then right
  for (const r of report.reviews) {
    const rv = exams.review(userId, r.id);
    assert.ok(rv.items.every((it) => it.answer === undefined));
    const full = JSON.parse(String((db.prepare('SELECT items FROM exam_reviews WHERE id = ?').get(r.id) as { items: string }).items)) as Item[];
    for (const it of full) { const res = exams.reviewAnswer(userId, r.id, it.idx, { choice: (it.answer! + 1) % it.options!.length }); assert.equal(res.correct, false); assert.equal(res.answer, it.answer); }
    const bad = exams.reviewFinish(userId, r.id);
    assert.equal(bad.done, false);
    assert.deepEqual(exams.review(userId, r.id).answers, {}, 'cleared to try again');
    for (const it of full) assert.equal(exams.reviewAnswer(userId, r.id, it.idx, { choice: it.answer! }).correct, true);
    assert.deepEqual(exams.reviewFinish(userId, r.id), { score: 100, done: true, required: 80 });
  }
  o = exams.overview(userId);
  assert.equal(o.weekly.status, 'retake_available');
  const retake = exams.start(userId, 'weekly');
  for (const it of fullItems(db, retake.examId)) {
    if (it.kind === 'speak') await exams.speak(userId, retake.examId, it.idx, wav());
    else exams.answer(userId, retake.examId, it.idx, { choice: it.answer });
  }
  assert.equal(exams.submit(userId, retake.examId).report.passed, true);
  assert.equal(exams.overview(userId).history[0].retake, true);
  assert.equal(exams.overview(userId).weekly.status, 'locked');
});

test('monthly: passing promotes to the next stage (only way to advance), comparison next month; progress page totals', () => {
  const { exams, userId, start, setToday, db } = setup();
  const stage0 = exams.overview(userId).stage.index;
  const take = (type: 'weekly' | 'monthly', good: boolean) => {
    const { examId } = exams.start(userId, type);
    for (const it of fullItems(db, examId)) exams.answer(userId, examId, it.idx, it.kind === 'speak' ? { skip: true } : { choice: good ? it.answer : (it.answer! + 1) % it.options!.length });
    return exams.submit(userId, examId).report;
  };
  setToday(addDays(start, 30));
  const failed = take('monthly', false);
  assert.equal(failed.promotion, null);
  assert.ok(failed.notReadyBecause!.includes('overall'));
  assert.equal(failed.comparison!.previous, null);
  assert.ok(failed.development);
  assert.equal(exams.overview(userId).stage.index, stage0, 'failing does not promote');
  setToday(addDays(start, 60));
  const passed = take('monthly', true);
  assert.equal(passed.promotion!.from.index, stage0);
  assert.equal(passed.promotion!.to.index, stage0 + 1);
  assert.equal(passed.comparison!.previous!.overall, failed.overall);
  assert.ok(passed.comparison!.overallDelta! > 0);
  assert.equal(exams.overview(userId).stage.title.en, STAGES[stage0 + 1].title.en);
  // progress page
  db.prepare('INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)').run(userId, addDays(start, 58), 30, userId, addDays(start, 59), 45, userId, addDays(start, 60), 60);
  const p = exams.progress(userId);
  assert.equal(p.totals.studyMinutes, 135);
  assert.equal(p.totals.streak, 3);
  assert.equal(p.totals.bestStreak, 3);
  assert.equal(p.totals.exams, 2);
  assert.equal(p.totals.passed, 1);
  assert.equal(p.days.length, 30);
  assert.equal(p.days.at(-1)!.minutes, 60);
  assert.equal(p.history.length, 2);
  assert.equal(p.skills.find((s) => s.skill === 'listening')!.score, 100);
  assert.equal(p.skills.find((s) => s.skill === 'pronunciation')!.score, null);
  assert.equal(p.stage.index, stage0 + 1);
  assert.ok(p.placement);
});
