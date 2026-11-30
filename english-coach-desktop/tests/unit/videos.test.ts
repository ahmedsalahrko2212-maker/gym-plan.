import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createVocab } from '../../src/main/vocab';
import { createVideos } from '../../src/main/videos';
import { VIDEOS, LEVELS } from '../../src/main/data/videos';

function setup() {
  const db = openDb(':memory:');
  const today = () => '2026-04-01';
  const acc = createAccounts(db);
  const vocab = createVocab(db, { today });
  const videos = createVideos(db, { today, addWord: (u, w) => vocab.addWord(u, w), inNotebook: (u, w) => vocab.inNotebook(u, w) });
  const { userId } = acc.register({ name: 'Ahmed', email: 'vid@t.io', password: 'password1' });
  return { acc, vocab, videos, userId };
}

test('library: 12 real Commons clips, 3 per level, licensed sources, timed bilingual cues, valid questions', () => {
  assert.equal(VIDEOS.length, 12);
  for (const l of LEVELS) assert.equal(VIDEOS.filter((v) => v.level === l.id).length, 3);
  for (const v of VIDEOS) {
    assert.match(v.media.webm, /^https:\/\/upload\.wikimedia\.org\//);
    assert.match(v.media.mp4, /^https:\/\/upload\.wikimedia\.org\//);
    assert.ok(v.source.license && v.source.author && v.source.pageUrl.startsWith('https://commons.wikimedia.org/'));
    v.cues.forEach((c, i) => { assert.ok(c.en && c.ar && c.end > c.start, `${v.id} cue ${i}`); if (i) assert.ok(c.start >= v.cues[i - 1].start); });
    assert.ok(v.cues.at(-1)!.end <= v.duration + 1, v.id);
    for (const q of v.questions) { assert.ok(q.answer >= 0 && new Set(q.options).size === q.options.length); assert.ok(q.cue >= 0 && q.cue < v.cues.length, `${v.id} cue ref`); }
  }
});

test('progress: quiz only after watching, graded in the main process, best score kept; keywords → notebook', () => {
  const { acc, videos, vocab, userId } = setup();
  assert.equal(videos.library(userId).recommendedLevel, 'beginner');
  acc.submitPlacement(userId, { l1: 1 }); // still beginner
  const d = videos.detail(userId, 'sarah');
  assert.ok(d.video.questions.every((q) => !('answer' in q)));
  assert.throws(() => videos.detail(userId, 'nope'), /video_not_found/);
  const real = VIDEOS.find((v) => v.id === 'sarah')!;
  const right = real.questions.map((q) => q.answer);
  assert.throws(() => videos.quiz(userId, 'sarah', right), /watch_first/);
  assert.equal(videos.watched(userId, 'sarah').watched, true);
  assert.throws(() => videos.quiz(userId, 'sarah', [0]), /answer_all_questions/);
  const wrong = right.map((a, i) => (i === 0 ? (a + 1) % 3 : a));
  let r = videos.quiz(userId, 'sarah', wrong);
  assert.equal(r.result.score, right.length - 1);
  assert.equal(r.result.cues[0], real.questions[0].cue, 'the sentence to replay is returned');
  r = videos.quiz(userId, 'sarah', right);
  assert.equal(r.progress.bestScore, right.length);
  videos.quiz(userId, 'sarah', wrong);
  assert.equal(videos.library(userId).levels[0].completed, 1);
  assert.equal(videos.library(userId).videos.find((v) => v.id === 'sarah')!.progress.bestScore, right.length, 'best score kept');
  assert.deepEqual(videos.summary(userId), { watched: 1, completed: 1, total: 12 });
  // keywords
  const kw = d.video.keywords.find((k) => k.wordId)!;
  assert.equal(videos.keyword(userId, 'sarah', kw.en).added, true);
  assert.equal(videos.keyword(userId, 'sarah', kw.en).added, false);
  assert.equal(videos.detail(userId, 'sarah').video.keywords.find((k) => k.en === kw.en)!.inNotebook, true);
  assert.equal(vocab.notebook(userId, {}).words[0].state.source, 'video');
  assert.throws(() => videos.keyword(userId, 'sarah', 'xyz'), /word_not_in_bank/);
});
