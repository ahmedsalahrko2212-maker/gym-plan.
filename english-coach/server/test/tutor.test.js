// Tests for the AI voice tutor. Real Anthropic / Azure are replaced by local HTTP servers that mimic their
// REST interfaces, so we can check the exact requests the app sends (headers, model, schema, caching, history).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { createTutorAI, SYSTEM_PROMPT } from '../src/tutor/ai.js';
import { createSpeech } from '../src/tutor/speech.js';

// ---------------- fake Anthropic Messages API ----------------
const anth = { requests: [], queue: [], status: 200 };
const anthServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body || '{}');
    anth.requests.push({ url: req.url, headers: req.headers, body: json });
    if (anth.status !== 200) {
      res.writeHead(anth.status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
    }
    const output = anth.queue.shift();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: `msg_${anth.requests.length}`, type: 'message', role: 'assistant', model: json.model,
      content: [{ type: 'thinking', thinking: '', signature: `sig${anth.requests.length}` }, { type: 'text', text: JSON.stringify(output) }],
      stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 120, output_tokens: 180, cache_read_input_tokens: 2500, cache_creation_input_tokens: 300 },
    }));
  });
});

// ---------------- fake Azure Speech ----------------
const az = { stt: [], tts: [], sttReply: null };
const azServer = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (req.url.startsWith('/stt')) {
      az.stt.push({ url: req.url, headers: req.headers, size: body.length });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(az.sttReply));
    }
    az.tts.push({ headers: req.headers, body: body.toString() });
    res.writeHead(200, { 'content-type': 'audio/mpeg' });
    res.end(Buffer.from('ID3fake-mp3-bytes'));
  });
});

let now = Date.UTC(2026, 11, 1, 18, 0, 0);
let server, base, noKeyServer, noKeyBase;
const ttsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'));

before(async () => {
  await new Promise((r) => anthServer.listen(0, r));
  await new Promise((r) => azServer.listen(0, r));
  const ai = createTutorAI({ apiKey: 'test-key', baseURL: `http://127.0.0.1:${anthServer.address().port}` });
  const speech = createSpeech({ key: 'az-key', sttUrl: `http://127.0.0.1:${azServer.address().port}/stt`, ttsUrl: `http://127.0.0.1:${azServer.address().port}/tts`, cacheDir: ttsDir });
  const app = createApp({ db: openDb(':memory:'), secret: 't', clock: () => now, ai, speech });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  const app2 = createApp({ db: openDb(':memory:'), secret: 't', ai: createTutorAI({ apiKey: '' }), speech: createSpeech({ key: '' }) });
  await new Promise((r) => { noKeyServer = app2.listen(0, r); });
  noKeyBase = `http://127.0.0.1:${noKeyServer.address().port}`;
});
after(() => { server.close(); noKeyServer.close(); anthServer.close(); azServer.close(); });

function client(b = () => base) {
  let cookie = '';
  return async (method, url, body, { raw, type } = {}) => {
    const res = await fetch(b() + url, {
      method,
      headers: { 'content-type': type || 'application/json', ...(cookie ? { cookie } : {}) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
}
async function learner(b, email) {
  const api = client(b);
  await api('POST', '/api/auth/register', { name: 'Ahmed Salah', email, password: 'secret123' });
  await api('POST', '/api/placement/submit', { answers: {} });
  return api;
}
const turnOut = (o = {}) => ({
  understood: true,
  correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' },
  reply_en: 'Nice to meet you, Ahmed. Where are you from?', reply_ar: 'سعيد بمقابلتك يا أحمد. من أين أنت؟',
  help_ar: '', new_words: [], encouragement_ar: '', conversation_can_end: false, ...o,
});
const fakeWav = () => { const b = Buffer.alloc(4000); b.write('RIFF', 0); b.write('WAVE', 8); return b; };

test('without API keys the tutor reports it is not configured (no fake answers)', async () => {
  const api = await learner(() => noKeyBase, 'nokey@test.com');
  const st = (await api('GET', '/api/tutor/status')).body;
  assert.equal(st.ai, false);
  assert.equal(st.speech, 'browser');
  assert.equal(st.minutesGoal, 20);
  assert.equal(st.scenarios.length, 17);
  assert.equal(st.scenarios.filter((s) => s.group === 'work').length, 7);
  assert.equal((await api('POST', '/api/tutor/sessions', { scenario: 'introductions' })).body.error, 'ai_not_configured');
  assert.equal((await api('GET', '/api/speech/tts?text=hello')).body.error, 'speech_not_configured');
});

test('conversation: Claude request shape, correction flow, history with thinking blocks, timer, report, history list', async () => {
  const api = await learner(() => base, 'tutor@test.com');
  const today = '2026-12-01';
  let st = (await api('GET', `/api/tutor/status?today=${today}`)).body;
  assert.deepEqual([st.ai, st.speech, st.model], [true, 'azure', 'claude-opus-5-5']);
  assert.equal((await api('POST', '/api/tutor/sessions', { scenario: 'nope' })).body.error, 'invalid_scenario');

  // start: opener is instant, no AI call
  let r = await api('POST', '/api/tutor/sessions', { scenario: 'introductions', today });
  assert.equal(r.status, 201);
  const id = r.body.session.id;
  assert.equal(r.body.session.turns[0].en, "Hi! I'm Emma. What's your name?");
  assert.equal(anth.requests.length, 0);

  // turn 1 — a mistake worth correcting
  anth.queue.push(turnOut({
    correction: { needed: true, said: 'My name Ahmed', correct: 'My name is Ahmed.', explanation_ar: 'نحتاج is بعد name.', category: 'verb_to_be', another_example: 'My city is Cairo.', another_example_ar: 'مدينتي القاهرة.' },
    reply_en: 'Nice to meet you, Ahmed! Can you say: My name is Ahmed?', reply_ar: 'سعيد بمقابلتك يا أحمد! هل يمكنك أن تقول: My name is Ahmed؟',
    new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }],
  }));
  now += 20_000;
  r = await api('POST', `/api/tutor/sessions/${id}/turn`, {
    text: 'My name Ahmed', today,
    pronunciation: { accuracy: 72, fluency: 80, completeness: 100, pronScore: 76, words: [{ word: 'name', accuracy: 45, errorType: 'Mispronunciation' }] },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.learner.en, 'My name Ahmed');
  assert.equal(r.body.learner.correction.correct, 'My name is Ahmed.');
  assert.equal(r.body.tutor.correction.explanation_ar, 'نحتاج is بعد name.');
  assert.ok(r.body.tutor.ar.includes('أحمد'));
  assert.ok(r.body.usage.estimatedUsd > 0);

  // what Claude received
  const req1 = anth.requests[0];
  assert.equal(req1.url.split('?')[0], '/v1/messages');
  assert.equal(req1.headers.authorization, 'Bearer test-key'); // SDK 1.x sends API keys as a Bearer token
  assert.match(req1.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(req1.body.model, 'claude-opus-5-5');
  assert.equal(req1.body.fallbacks, 'default');
  assert.deepEqual(req1.body.cache_control, { type: 'ephemeral' });
  assert.equal(req1.body.output_config.effort, 'low');
  assert.equal(req1.body.output_config.format.type, 'json_schema');
  assert.ok(req1.body.output_config.format.schema.properties.correction);
  assert.equal(req1.body.system[0].text, SYSTEM_PROMPT, 'shared system prompt first (cacheable for everyone)');
  assert.match(req1.body.system[1].text, /Learner first name: Ahmed\nLearner level: Pre-A1/);
  assert.match(req1.body.system[1].text, /Scenario: Meeting someone/);
  assert.equal(req1.body.messages.length, 1);
  assert.match(req1.body.messages[0].content, /Learner said \(speech-to-text\): "My name Ahmed"/);
  assert.match(req1.body.messages[0].content, /low words: name \(45\)/);

  // turn 2 — the learner repeats; history replays the previous assistant content unchanged (incl. thinking)
  anth.queue.push(turnOut({ reply_en: 'Great! Where are you from?', reply_ar: 'رائع! من أين أنت؟' }));
  now += 20_000;
  r = await api('POST', `/api/tutor/sessions/${id}/turn`, { text: 'My name is Ahmed.', today });
  assert.equal(r.body.learner.correction, null);
  const req2 = anth.requests[1];
  assert.equal(req2.body.messages.length, 3);
  assert.equal(req2.body.messages[1].role, 'assistant');
  assert.equal(req2.body.messages[1].content[0].type, 'thinking');
  assert.equal(req2.body.messages[1].content[0].signature, 'sig1');
  assert.match(req2.body.messages[2].content, /They were asked to repeat: "My name is Ahmed\."/);

  // "I don't understand" button
  anth.queue.push(turnOut({ reply_en: 'Where are you from? Egypt?', help_ar: 'يسألك من أين أنت. قل: I am from Egypt.' }));
  r = await api('POST', `/api/tutor/sessions/${id}/turn`, { help: true, today });
  assert.equal(r.body.tutor.helpAr, 'يسألك من أين أنت. قل: I am from Egypt.');
  assert.match(anth.requests[2].body.messages.at(-1).content, /pressed "I don't understand"/);
  assert.equal((await api('POST', `/api/tutor/sessions/${id}/turn`, { text: '  ', today })).body.error, 'empty_turn');

  // timer: heartbeats count real time, but a long gap (tab closed) counts at most 30 s
  for (let i = 0; i < 40; i++) { now += 15_000; await api('POST', `/api/tutor/sessions/${id}/heartbeat`, { today }); }
  now += 60 * 60_000;
  r = await api('POST', `/api/tutor/sessions/${id}/heartbeat`, { today });
  assert.equal(r.body.minutesToday, 11, '40×15s + 2 turns×20s + capped 30s gap');

  // near the 20 minutes, the tutor is told to start closing
  for (let i = 0; i < 36; i++) { now += 15_000; await api('POST', `/api/tutor/sessions/${id}/heartbeat`, { today }); }
  anth.queue.push(turnOut({ reply_en: 'I am from Egypt too! Goodbye for today.', conversation_can_end: true, new_words: [{ en: 'too', ar: 'أيضاً' }] }));
  r = await api('POST', `/api/tutor/sessions/${id}/turn`, { text: 'I am from Egypt.', today, pronunciation: { accuracy: 90, fluency: 85, completeness: 100, pronScore: 88, words: [] } });
  assert.ok(r.body.minutesToday >= 18);
  assert.match(anth.requests[3].body.messages.at(-1).content, /start closing the conversation/);

  // end → report (measured stats + Claude's analysis)
  anth.queue.push({
    level: 'A1', level_comment_ar: 'بداية جيدة جداً.', summary_ar: 'تحدثت بثقة.', strengths_ar: ['التحية'],
    recurring_errors: [{ category: 'verb_to_be', description_ar: 'نسيان is', example_wrong: 'My name Ahmed', example_right: 'My name is Ahmed', count: 1 }],
    new_words: [{ en: 'from', ar: 'من' }], pronunciation_comment_ar: 'نطقك واضح، انتبه لكلمة name.', next_steps_ar: ['تدرب على is'],
  });
  r = await api('POST', `/api/tutor/sessions/${id}/end`, { today });
  const rep = r.body.session.report;
  assert.equal(r.body.session.status, 'ended');
  assert.equal(rep.stats.utterances, 3);
  assert.equal(rep.stats.sentences, 3);
  assert.equal(rep.stats.corrections, 1);
  assert.deepEqual(rep.stats.correctionsByCategory, { verb_to_be: 1 });
  assert.equal(rep.stats.helpRequests, 1);
  assert.equal(rep.stats.pronunciation.pronScore, 82);
  assert.deepEqual(rep.stats.pronunciation.weakWords, [{ word: 'name', accuracy: 45 }]);
  assert.equal(rep.ai.level, 'A1');
  assert.ok(rep.words.some((w) => w.en === 'nice to meet you' && w.wordId === 'nice-to-meet-you'));
  assert.match(anth.requests[4].body.messages[0].content, /Transcript:\nCoach: Hi! I'm Emma/);
  assert.match(anth.requests[4].body.messages[0].content, /\[corrected to: "My name is Ahmed\." \(verb_to_be\)\]/);
  assert.equal((await api('POST', `/api/tutor/sessions/${id}/turn`, { text: 'hi', today })).body.error, 'session_ended');

  // words → notebook; history; streak minutes
  assert.ok((await api('POST', `/api/tutor/sessions/${id}/save-words`, { today })).body.added >= 2);
  st = (await api('GET', `/api/tutor/status?today=${today}`)).body;
  assert.equal(st.history.length, 1);
  assert.equal(st.history[0].level, 'A1');
  assert.equal(st.scenarios.find((s) => s.id === 'introductions').practiced, 1);
  const saved = (await api('GET', `/api/tutor/sessions/${id}?today=${today}`)).body.session;
  assert.equal(saved.turns.length, 9);
  const dash = (await api('GET', `/api/dashboard?today=${today}`)).body;
  assert.ok(dash.tutor.minutesToday >= 18);
  assert.equal(dash.studiedToday, true);
});

test('AI errors are reported clearly', async () => {
  const api = await learner(() => base, 'tutor-err@test.com');
  const r = await api('POST', '/api/tutor/sessions', { scenario: 'food' });
  anth.status = 401;
  const t = await api('POST', `/api/tutor/sessions/${r.body.session.id}/turn`, { text: 'I like pizza' });
  anth.status = 200;
  assert.equal(t.status, 502);
  assert.equal(t.body.error, 'ai_auth');
});

test('Azure speech: recognition + pronunciation scores, TTS with cache', async () => {
  const api = await learner(() => base, 'speech@test.com');
  az.sttReply = {
    RecognitionStatus: 'Success', DisplayText: 'My name is Ahmed.',
    NBest: [{ Confidence: 0.93, Lexical: 'my name is ahmed', Display: 'My name is Ahmed.', AccuracyScore: 88, FluencyScore: 91, CompletenessScore: 100, PronScore: 89.4,
      Words: [{ Word: 'my', AccuracyScore: 98, ErrorType: 'None' }, { Word: 'name', AccuracyScore: 52, ErrorType: 'Mispronunciation' }] }],
  };
  let r = await api('POST', '/api/speech/recognize', undefined, { raw: fakeWav(), type: 'audio/wav' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.text, 'My name is Ahmed.');
  assert.equal(r.body.pronunciation.pronScore, 89.4);
  assert.deepEqual(r.body.pronunciation.words[1], { word: 'name', accuracy: 52, errorType: 'Mispronunciation' });
  const s1 = az.stt.at(-1);
  assert.match(s1.url, /^\/stt\?language=en-US&format=detailed$/);
  assert.equal(s1.headers['ocp-apim-subscription-key'], 'az-key');
  assert.equal(s1.headers['content-type'], 'audio/wav; codecs=audio/pcm; samplerate=16000');
  const pa = JSON.parse(Buffer.from(s1.headers['pronunciation-assessment'], 'base64').toString());
  assert.deepEqual(pa, { ReferenceText: '', GradingSystem: 'HundredMark', Granularity: 'Word', Dimension: 'Comprehensive', EnableMiscue: false });

  // scripted: repeat the correct sentence; nested score shape (SDK-style JSON) is read too
  az.sttReply = { RecognitionStatus: 'Success', DisplayText: 'My name is Ahmed.', NBest: [{ Display: 'My name is Ahmed.', Lexical: 'my name is ahmed', PronunciationAssessment: { AccuracyScore: 95, FluencyScore: 90, CompletenessScore: 100, PronScore: 94 }, Words: [{ Word: 'name', PronunciationAssessment: { AccuracyScore: 91, ErrorType: 'None' } }] }] };
  r = await api('POST', `/api/speech/recognize?ref=${encodeURIComponent('My name is Ahmed.')}`, undefined, { raw: fakeWav(), type: 'audio/wav' });
  assert.equal(r.body.pronunciation.pronScore, 94);
  assert.equal(r.body.pronunciation.words[0].accuracy, 91);
  assert.equal(JSON.parse(Buffer.from(az.stt.at(-1).headers['pronunciation-assessment'], 'base64').toString()).ReferenceText, 'My name is Ahmed.');

  az.sttReply = { RecognitionStatus: 'InitialSilenceTimeout' };
  r = await api('POST', '/api/speech/recognize', undefined, { raw: fakeWav(), type: 'audio/wav' });
  assert.deepEqual([r.body.text, r.body.status], ['', 'InitialSilenceTimeout']);
  assert.equal((await api('POST', '/api/speech/recognize', undefined, { raw: Buffer.alloc(3000), type: 'audio/wav' })).body.error, 'invalid_audio');

  // TTS: SSML with voice + slow rate, escaped text; cached the second time
  const before = az.tts.length;
  r = await api('GET', `/api/speech/tts?text=${encodeURIComponent("Fish & chips? <yes>")}&slow=1`);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  assert.equal(r.body.toString(), 'ID3fake-mp3-bytes');
  assert.equal(r.headers.get('x-tts-cache'), 'miss');
  const t = az.tts.at(-1);
  assert.equal(t.headers['x-microsoft-outputformat'], 'audio-24khz-48kbitrate-mono-mp3');
  assert.equal(t.headers['content-type'], 'application/ssml+xml');
  assert.match(t.body, /<voice name="en-US-JennyNeural"><prosody rate="-35%">Fish &amp; chips\? &lt;yes&gt;<\/prosody>/);
  r = await api('GET', `/api/speech/tts?text=${encodeURIComponent("Fish & chips? <yes>")}&slow=1`);
  assert.equal(r.headers.get('x-tts-cache'), 'hit');
  assert.equal(az.tts.length, before + 1, 'cached audio is not paid for twice');
});
