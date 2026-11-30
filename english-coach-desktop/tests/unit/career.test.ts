import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createVocab } from '../../src/main/vocab';
import { createCareer, checkEmail, unitQuiz, trackQuiz } from '../../src/main/career';
import { assess, buildPlan, createCoach, type AssessInput } from '../../src/main/coach';
import { TRACKS, UNITS } from '../../src/main/data/professional';
import { scenarioById } from '../../src/main/tutor/scenarios';

function setup(ai: { enabled: boolean; fail?: boolean } = { enabled: false }) {
  const db = openDb(':memory:');
  let today = '2026-05-01';
  const acc = createAccounts(db);
  let cap: number | null = null;
  const vocab = createVocab(db, { today: () => today, getWordsCap: () => cap });
  const sent: string[] = [];
  const career = createCareer(db, {
    today: () => today, speechMode: () => 'local',
    getAI: () => ({ enabled: ai.enabled, async writing({ text }: { task: string; text: string }) {
      sent.push(text);
      if (ai.fail) throw Object.assign(new Error('x'), { code: 'ai_bad_output' });
      return { output: { score: 80, corrected: text.replace('i am', 'I am'), feedback_ar: 'جيد', mistakes: [{ wrong: 'i am', right: 'I am', explanation_ar: 'حرف كبير' }], useful_phrase: { en: 'Best regards,', ar: 'مع التحية' } } };
    } }),
    addWord: (u, w) => vocab.addWord(u, w, 'career'), states: (u, ids) => vocab.states(u, ids),
  });
  const { userId } = acc.register({ name: 'Ahmed', email: 'c@t.io', password: 'password1' });
  acc.submitPlacement(userId, {});
  return { db, acc, vocab, career, userId, sent, setToday: (d: string) => { today = d; }, setCap: (n: number | null) => { cap = n; } };
}

test('content: 4 field tracks with 12 words each, 8 units with phrases, dialogue, questions; role-plays exist', () => {
  assert.deepEqual(TRACKS.map((t) => t.id), ['general', 'tech', 'customer', 'health']);
  for (const t of TRACKS) { assert.equal(t.words.length, 12, t.id); assert.ok(t.terms.length >= 4 && t.dialogue.lines.length >= 4); }
  assert.equal(UNITS.length, 8);
  for (const u of UNITS) {
    assert.ok(u.phrases.length >= 5 && u.dialogue.lines.length >= 4 && u.questions.length >= 2, u.id);
    if (u.tutor) assert.ok(scenarioById(u.tutor), `${u.id} role-play`);
    for (const qq of unitQuiz(u)) assert.ok(qq.answer >= 0 && new Set(qq.options).size === qq.options.length, `${u.id} q${qq.idx}`);
  }
  for (const t of TRACKS) assert.equal(trackQuiz(t).length, t.terms.length + 6);
});

test('tracks: choose a field, save its words to the notebook (SRS), quiz graded in the main process; daily sets never use work words', () => {
  const { career, vocab, userId } = setup();
  assert.equal(career.overview(userId).current, 'general');
  assert.throws(() => career.setTrack(userId, 'space'), /track_not_found/);
  career.setTrack(userId, 'tech');
  assert.equal(career.summary(userId).track.id, 'tech');
  const d = career.track(userId, 'tech');
  assert.ok(d.quiz.every((x) => !('answer' in x)));
  const one = career.saveWords(userId, 'tech', d.track.words[0].id);
  assert.equal(one.added, 1);
  assert.throws(() => career.saveWords(userId, 'tech', 'not-a-word'), /invalid_word/);
  assert.equal(career.saveWords(userId, 'tech').added, 11);
  assert.equal(career.summary(userId).trackWordsSaved, 12);
  assert.equal(vocab.notebook(userId, {}).words.filter((w) => w.state.source === 'career').length, 12);
  const set = vocab.todaySet(userId).set;
  assert.ok(set.words.every((w) => w.topic !== 'work'), 'daily sets use general words only');
  const full = trackQuiz(TRACKS[1]);
  assert.throws(() => career.trackQuiz(userId, 'tech', [0]), /answer_all_questions/);
  const wrong = career.trackQuiz(userId, 'tech', full.map((x) => (x.answer + 1) % x.options.length));
  assert.equal(wrong.passed, false);
  const right = career.trackQuiz(userId, 'tech', full.map((x) => x.answer));
  assert.equal(right.score, 100);
  assert.equal(right.progress.attempts, 2);
  assert.equal(career.summary(userId).trackQuizDone, true);
});

test('units: quiz completes a unit at ≥70% and moves "next"; email = rule checks (+ Claude when a key is set)', async () => {
  const { career, userId, sent } = setup({ enabled: true });
  const u0 = UNITS[0];
  assert.equal(career.summary(userId).next!.id, u0.id);
  const quiz = unitQuiz(u0);
  career.unitQuiz(userId, u0.id, quiz.map((x) => x.answer));
  assert.equal(career.summary(userId).next!.id, UNITS[1].id);
  assert.equal(career.overview(userId).units[0].quiz.completed, true);
  const email = UNITS.find((u) => u.writingTasks)!;
  const task = email.writingTasks![0];
  const bad = checkEmail('i want day off', task);
  assert.ok(bad.score < 50);
  const good = 'Dear Mr. Lee,\nI am writing to ask for a day off on Thursday. I have a family appointment in the morning. I will finish my tasks before Thursday.\nCould you please tell me if this is OK?\nThank you for your help.\nBest regards,\nAhmed';
  assert.equal(checkEmail(good, task).score, 100);
  await assert.rejects(career.write(userId, task.id, 'short'), /email_too_short/);
  await assert.rejects(career.write(userId, 'nope', good), /invalid_task/);
  const r = await career.write(userId, task.id, good);
  assert.equal(sent.length, 1);
  assert.equal(r.writing.ai!.score, 80);
  assert.equal(r.writing.score, 90, 'average of rules (100) and Claude (80)');
  assert.equal(r.passed, true);
  assert.equal(career.unit(userId, email.id).unit.writingTasks!.find((w) => w.id === task.id)!.done, true);
  assert.equal(career.unit(userId, email.id).writings.length, 1);
});

test('email without a key or when Claude fails: rule checks still score it, honest aiError', async () => {
  const { career, userId } = setup({ enabled: true, fail: true });
  const task = UNITS.find((u) => u.writingTasks)!.writingTasks![0];
  const r = await career.write(userId, task.id, 'Hello Mr. Lee, I need a day off on Thursday please. Thanks.');
  assert.equal(r.writing.ai, null);
  assert.equal(r.aiError, 'ai_bad_output');
  assert.equal(r.writing.score, checkEmail('Hello Mr. Lee, I need a day off on Thursday please. Thanks.', task).score);
});

const base: AssessInput = { examSkills: {}, examOveralls: [], videoScores: [], reviews: { total: 0, wrong: 0 }, forgotten: 0, due: 0, tutor: { minutes7: 0, sessions7: 0, pron: null }, difficulty: 0, changedDate: '2026-05-01', today: '2026-05-01' };
test('coach.assess: weak skills, fewer new words when forgetting, gradual difficulty (≤ 1 step a week, needs evidence)', () => {
  let a = assess(base);
  assert.equal(a.skills.listening.status, 'unknown');
  assert.equal(a.change, null);
  a = assess({ ...base, examSkills: { listening: 40, conversation: 90, pronunciation: 88, vocabulary: 90 }, reviews: { total: 10, wrong: 1 } });
  assert.equal(a.skills.listening.status, 'weak');
  assert.equal(a.skills.memory.status, 'strong');
  a = assess({ ...base, forgotten: 9 });
  assert.equal(a.skills.memory.status, 'weak');
  assert.equal(a.wordsCap, 5);
  const strong = { ...base, examOveralls: [95], examSkills: { listening: 95, conversation: 92, vocabulary: 94 }, videoScores: [{ pct: 100, level: 'beginner' }] };
  assert.equal(assess(strong).change, null, 'not within a week of the last change');
  a = assess({ ...strong, today: '2026-05-08' });
  assert.equal(a.change, 'up');
  assert.equal(a.difficulty, 1);
  a = assess({ ...base, difficulty: 2, today: '2026-05-09', examOveralls: [30], examSkills: { listening: 30, conversation: 35 } });
  assert.equal(a.change, 'down');
  assert.equal(a.difficulty, 1);
});

test('coach.buildPlan: weak skills first, each task links to its real page', () => {
  const a = assess({ ...base, examSkills: { listening: 40 } });
  const items = buildPlan(a, { hasPath: true, lessonDoneToday: false, lessonLink: '/lessons/2', due: 4, nextVideo: { id: 'sarah', title: { ar: 'س', en: 's' }, level: 'beginner' }, pendingReviews: 1, examDue: 'weekly', careerNext: { id: 'colleagues', icon: '☕', title: { ar: 'ز', en: 'c' } } });
  assert.equal(items[0].id, 'listening');
  assert.equal(items[0].link, '/videos/sarah');
  assert.equal(items[1].link, '/lessons/2');
  assert.deepEqual(items.map((x) => x.id).sort(), ['career', 'exam', 'exam-review', 'lesson', 'listening', 'review', 'voice']);
});

test('coach in the program: starts at the placement level, caps new words in daily sets while forgetting', () => {
  const { db, vocab, userId, setCap } = setup();
  const coach = createCoach(db, { today: () => '2026-05-01', dailySummary: () => ({ currentDay: 1, finished: false }), examSummary: () => null, careerNext: () => null });
  const plan = coach.plan(userId)!;
  assert.equal(plan.difficulty.level, 'beginner');
  assert.equal(plan.plan[0].kind, 'lesson');
  assert.equal(coach.wordsCap(userId), null);
  // 9 forgotten words → cap 5 (the vocab module asks the coach)
  db.exec(`UPDATE profiles SET words_per_day = 8 WHERE user_id = ${userId}`);
  for (let i = 0; i < 9; i++) db.prepare("INSERT INTO user_words (user_id, word_id, added_date, due_date, last_result) VALUES (?, ?, '2026-04-01', '2026-05-01', 0)").run(userId, `w${i}`);
  assert.equal(coach.wordsCap(userId), 5);
  setCap(coach.wordsCap(userId));
  db.exec(`DELETE FROM user_words WHERE word_id LIKE 'w%'`);
  const s = vocab.summary(userId);
  assert.equal(s.wordsPerDay, 8);
  assert.equal(s.wordsToday, 5);
  assert.equal(vocab.todaySet(userId).set.words.length, 5);
});
