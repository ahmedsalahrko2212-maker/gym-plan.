import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { VIDEOS, LEVELS } from '../src/data/videos.js';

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

test('video catalogue: real Commons sources, valid subtitles, keywords and questions', () => {
  assert.equal(LEVELS.length, 4);
  for (const l of LEVELS) assert.ok(VIDEOS.filter((v) => v.level === l.id).length >= 3, `level ${l.id}`);
  assert.equal(new Set(VIDEOS.map((v) => v.id)).size, VIDEOS.length);
  for (const v of VIDEOS) {
    // sources come from Wikimedia Commons with a free licence
    assert.match(v.media.webm, /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/transcoded\/.+\.vp9\.webm$/, v.id);
    assert.match(v.media.mp4, /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/transcoded\/.+\.mpeg4\.mov$/, v.id);
    assert.match(v.media.poster, /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\.jpg$/, v.id);
    assert.match(v.source.pageUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    assert.ok(['Public domain', 'CC BY-SA 3.0', 'CC BY-SA 4.0', 'CC BY 3.0', 'CC BY 4.0'].includes(v.source.license), `${v.id} licence ${v.source.license}`);
    assert.ok(v.source.author, `${v.id} author`);
    // subtitles: ordered, inside the clip, both languages
    assert.ok(v.cues.length >= 6, `${v.id} cues`);
    v.cues.forEach((c, i) => {
      assert.ok(c.end > c.start && c.end <= v.duration + 0.5, `${v.id} cue ${i} times`);
      if (i) assert.ok(c.start >= v.cues[i - 1].start, `${v.id} cue ${i} order`);
      assert.ok(c.en && c.ar && /[؀-ۿ]/.test(c.ar), `${v.id} cue ${i} text`);
    });
    // every important word really appears in the transcript
    const text = v.cues.map((c) => c.en).join(' ');
    for (const kw of v.keywords) {
      assert.match(text, new RegExp(`\\b${kw.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), `${v.id}: keyword "${kw.en}" not in transcript`);
    }
    assert.ok(v.keywords.length >= 6);
    // questions
    assert.ok(v.questions.length >= 4);
    for (const q of v.questions) {
      assert.equal(new Set(q.options).size, q.options.length);
      assert.ok(q.answer >= 0 && q.answer < q.options.length);
      assert.ok(Number.isInteger(q.cue) && q.cue >= 0 && q.cue < v.cues.length, `${v.id} question cue`);
    }
  }
  // the right answer is not always in the same position
  assert.ok(new Set(VIDEOS.flatMap((v) => v.questions.map((q) => q.answer))).size >= 3);
});

test('videos API: list by level, details without answers, watch-gated quiz, best score, keyword → notebook', async () => {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Ahmed', email: 'video@test.com', password: 'secret123' });
  assert.equal((await api('GET', '/api/videos')).status, 200);
  await api('POST', '/api/placement/submit', { answers: {} });

  const list = (await api('GET', '/api/videos')).body;
  assert.equal(list.recommendedLevel, 'beginner');
  assert.equal(list.levels.length, 4);
  assert.equal(list.videos.length, VIDEOS.length);
  assert.ok(list.videos.every((v) => v.progress.watched === false));

  const d = (await api('GET', '/api/videos/sarah')).body;
  assert.ok(d.video.questions.every((q) => !('answer' in q)));
  assert.equal(d.video.cues[0].en, 'My name is Sarah.');
  assert.equal((await api('GET', '/api/videos/nope')).status, 404);

  // quiz locked until watched
  const v = VIDEOS.find((x) => x.id === 'sarah');
  const right = v.questions.map((q) => q.answer);
  assert.equal((await api('POST', '/api/videos/sarah/quiz', { answers: right })).body.error, 'watch_first');
  assert.equal((await api('POST', '/api/videos/sarah/watched', {})).body.progress.watched, true);
  assert.equal((await api('POST', '/api/videos/sarah/quiz', { answers: [0] })).status, 400);

  const wrong = right.map((a) => (a + 1) % 3);
  let r = (await api('POST', '/api/videos/sarah/quiz', { answers: wrong })).body;
  assert.equal(r.result.score, 0);
  assert.deepEqual(r.result.correct, right);
  assert.equal(r.result.cues.length, v.questions.length);
  r = (await api('POST', '/api/videos/sarah/quiz', { answers: right })).body;
  assert.equal(r.result.score, v.questions.length);
  r = (await api('POST', '/api/videos/sarah/quiz', { answers: wrong })).body;
  assert.equal(r.progress.bestScore, v.questions.length, 'best score kept');
  assert.equal(r.progress.lastScore, 0);
  assert.equal(r.progress.attempts, 3);
  assert.equal(r.progress.completed, true);

  const list2 = (await api('GET', '/api/videos')).body;
  assert.equal(list2.levels.find((l) => l.id === 'beginner').completed, 1);
  assert.equal((await api('GET', '/api/dashboard')).body.videos.completed, 1);

  // highlighted keyword that exists in the word bank → notebook
  const det = (await api('GET', '/api/videos/sarah')).body.video;
  assert.equal(det.keywords.find((kw) => kw.en === 'office').wordId, null);
  assert.equal(det.keywords.find((kw) => kw.en === 'name').wordId, 'name');
  let add = await api('POST', '/api/videos/sarah/keyword', { en: 'name', today: '2026-12-01' });
  assert.equal(add.body.added, true);
  add = await api('POST', '/api/videos/sarah/keyword', { en: 'name', today: '2026-12-01' });
  assert.equal(add.body.added, false);
  assert.equal((await api('POST', '/api/videos/sarah/keyword', { en: 'office' })).status, 404);
  const nb = (await api('GET', '/api/words/notebook?today=2026-12-01')).body;
  assert.deepEqual(nb.words.map((w) => w.en), ['name']);
  assert.equal(nb.words[0].state.source, 'video');
});
