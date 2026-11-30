import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { openDb } from '../../src/main/db';
import { createAccounts } from '../../src/main/account';
import { createVocab } from '../../src/main/vocab';
import { createTutor, aiErrorCode, computeStats } from '../../src/main/tutor/tutor';
import { createSpeech } from '../../src/main/tutor/speech';
import { createTutorAI, SYSTEM_PROMPT, TurnSchema, ReportSchema } from '../../src/main/tutor/ai';
import { SCENARIOS } from '../../src/main/tutor/scenarios';

const reply = (over: Record<string, unknown> = {}) => ({
  understood: true, correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' },
  reply_en: 'Nice to meet you! Where are you from?', reply_ar: 'سعيد بمقابلتك! من أين أنت؟', help_ar: '', new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }],
  encouragement_ar: 'ممتاز!', conversation_can_end: false, ...over,
});
function setup(opts: { ai?: boolean; speech?: boolean } = {}) {
  const db = openDb(':memory:');
  let t = 1_000_000;
  const calls: { turn: unknown[]; report: unknown[] } = { turn: [], report: [] };
  const ai = {
    enabled: opts.ai !== false, model: 'claude-opus-5-5',
    async turn(a: { history: unknown[]; learnerText: string }) {
      calls.turn.push(a);
      const wrong = /My name Ahmed/.test(a.learnerText);
      return { output: reply(wrong ? { correction: { needed: true, said: 'My name Ahmed', correct: 'My name is Ahmed.', explanation_ar: 'نحتاج is.', category: 'verb_to_be', another_example: 'My city is Cairo.', another_example_ar: 'مدينتي القاهرة.' } } : {}),
        content: [{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'text', text: '{}' }], usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 2000 }, model: 'claude-opus-5-5' };
    },
    async report(a: unknown) {
      calls.report.push(a);
      return { output: { level: 'A1', level_comment_ar: 'مبتدئ', summary_ar: 'جيد', strengths_ar: ['التحية'], recurring_errors: [], new_words: [{ en: 'hello', ar: 'مرحباً' }], pronunciation_comment_ar: '', next_steps_ar: ['تدرب'] }, content: [], usage: { input_tokens: 10, output_tokens: 10 }, model: 'claude-opus-5-5' };
    },
  };
  const speech = { enabled: opts.speech === true, async recognize() { return { text: 'Hello', status: 'Success', pronunciation: { accuracy: 90, fluency: 80, completeness: 100, prosody: null, pronScore: 85, words: [] } }; }, async tts() { return { audio: Buffer.from('ID3mp3'), cached: false }; } };
  const acc = createAccounts(db);
  const vocab = createVocab(db, { today: () => '2026-05-01' });
  const tutor = createTutor(db, { now: () => t, today: () => '2026-05-01', getAI: () => ai, getSpeech: () => speech, addWord: (u, w) => vocab.addWord(u, w, 'tutor'),
    addStudyMinutes: (u, d, m) => db.prepare('INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?) ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes').run(u, d, m) });
  const { userId } = acc.register({ name: 'Ahmed Salah', email: 't@t.io', password: 'password1' });
  acc.submitPlacement(userId, {});
  return { db, tutor, vocab, userId, calls, tick: (ms: number) => { t += ms; } };
}

test('scenarios + prompts: 10 daily + 7 work role-plays with openers and phrases; schemas define the structured output', () => {
  assert.equal(SCENARIOS.length, 17);
  assert.equal(SCENARIOS.filter((s) => s.group === 'work').length, 7);
  for (const s of SCENARIOS) assert.ok(s.opener.en && s.opener.ar && s.role && s.phrases.length >= 4, s.id);
  assert.ok(SYSTEM_PROMPT.includes('ONE question'));
  assert.ok(TurnSchema.safeParse(reply()).success);
  assert.equal(ReportSchema.safeParse({}).success, false);
  assert.equal(createTutorAI({ apiKey: null }).enabled, false);
});

test('without a Claude key: tutor reports not configured (no fake answers); speech not configured without Azure', async () => {
  const { tutor, userId } = setup({ ai: false });
  assert.equal(tutor.status(userId).ai, false);
  assert.equal(tutor.status(userId).speech, 'local');
  assert.throws(() => tutor.start(userId, 'introductions'), /ai_not_configured/);
  await assert.rejects(tutor.tts('hello', false), /speech_not_configured/);
});

test('conversation: opener, turns with history replayed (incl. thinking), correction, repeat target, timer cap, report, words', async () => {
  const { tutor, userId, calls, tick, vocab, db } = setup();
  assert.throws(() => tutor.start(userId, 'nope'), /invalid_scenario/);
  const { session } = tutor.start(userId, 'introductions');
  assert.equal(session.turns[0].en, SCENARIOS[0].opener.en);
  assert.equal(session.level, 'pre_a1');
  await assert.rejects(tutor.turn(userId, session.id, { text: '  ' }), /empty_turn/);
  tick(10_000);
  const t1 = await tutor.turn(userId, session.id, { text: 'My name Ahmed', pronunciation: { accuracy: 70, fluency: 60, completeness: 100, prosody: null, pronScore: 65, words: [{ word: 'name', accuracy: 40, errorType: 'Mispronunciation' }] } });
  assert.equal(t1.tutor.correction!.correct, 'My name is Ahmed.');
  assert.equal(t1.learner.pronunciation!.pronScore, 65);
  assert.ok((calls.turn[0] as { learnerText: string }).learnerText.includes('name (40)'));
  tick(10_000);
  await tutor.turn(userId, session.id, { text: 'My name is Ahmed.' });
  const second = calls.turn[1] as { history: { role: string; content: unknown }[]; learnerText: string };
  assert.equal(second.history.length, 2);
  assert.deepEqual((second.history[1].content as { type: string }[])[0].type, 'thinking', 'assistant content replayed unchanged');
  assert.ok(second.learnerText.includes('They were asked to repeat: "My name is Ahmed."'));
  await tutor.turn(userId, session.id, { help: true });
  // closed window: time between heartbeats counts at most 30 s
  tick(10 * 60_000);
  assert.ok(tutor.heartbeat(userId, session.id).durationMs <= 50_000 + 1);
  const ended = await tutor.end(userId, session.id);
  const r = ended.session.report!;
  assert.equal(r.stats.utterances, 2, 'a help request without words is not an utterance');
  assert.equal(r.stats.corrections, 1);
  assert.equal(r.stats.helpRequests, 1);
  assert.equal(r.ai!.level, 'A1');
  assert.ok(ended.session.usage!.estimatedUsd! > 0);
  assert.equal(ended.session.usage!.calls, 4);
  await assert.rejects(tutor.turn(userId, session.id, { text: 'hi' }), /session_ended/);
  assert.equal(tutor.saveWords(userId, session.id).added, 2, '"hello" and "nice to meet you" are in the word bank');
  assert.equal(vocab.notebook(userId, {}).words[0].state.source, 'tutor');
  assert.equal(tutor.status(userId).history[0].level, 'A1');
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM study_days').get() as { n: number }).n, 1);
});

test('speech: Azure REST requests (pronunciation header, SSML, cache) and error mapping', async () => {
  const seen: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  const fetchImpl = (async (url: string, init: { headers: Record<string, string>; body: unknown }) => {
    seen.push({ url, headers: init.headers, body: init.body });
    if (url.includes('stt')) return new Response(JSON.stringify({ RecognitionStatus: 'Success', DisplayText: 'Hello there.', NBest: [{ Display: 'Hello there.', Lexical: 'hello there', AccuracyScore: 90, FluencyScore: 80, CompletenessScore: 100, PronScore: 86, Words: [{ Word: 'hello', AccuracyScore: 95, ErrorType: 'None' }] }] }), { status: 200 });
    if (url.includes('bad')) return new Response('', { status: 401 });
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  }) as unknown as typeof fetch;
  const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
  const sp = createSpeech({ key: 'k', region: 'westeurope', cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tts-')), fetchImpl, sttUrl: 'https://x/stt', ttsUrl: 'https://x/tts' });
  const wav = Buffer.alloc(2000); wav.write('RIFF', 0);
  const r = await sp.recognize(wav, { referenceText: 'Hello there' });
  assert.equal(r.text, 'Hello there.');
  assert.equal(r.pronunciation!.pronScore, 86);
  assert.equal(JSON.parse(Buffer.from(seen[0].headers['Pronunciation-Assessment'], 'base64').toString()).ReferenceText, 'Hello there');
  assert.equal(seen[0].headers['Ocp-Apim-Subscription-Key'], 'k');
  await sp.tts('Hi & bye');
  assert.ok(String(seen[1].body).includes('Hi &amp; bye'));
  assert.equal((await sp.tts('Hi & bye')).cached, true);
  assert.equal(seen.length, 2, 'second time from the disk cache');
  await assert.rejects(createSpeech({ key: 'k', fetchImpl, ttsUrl: 'https://x/bad' }).tts('x'), /speech_auth/);
  assert.equal(aiErrorCode(new Anthropic.APIConnectionError({ message: 'x' })), 'ai_unreachable');
  assert.equal(computeStats([], 0).utterances, 0);
});
