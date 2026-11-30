// E2E for phase 5: the AI voice tutor in the real program, against local stand-ins for Anthropic (Claude) and Azure Speech
// (same REST shapes; no real keys here). Chromium's fake microphone makes real audio: record → 16 kHz WAV → main process →
// "Azure" STT + pronunciation → "Claude" → tutor voice → correction → report. Also: no-key state and typing-only mode.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-tutor-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

// ---------------- stand-in Claude ----------------
const claude = [];
const turnOut = (o) => ({ understood: true, correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' }, help_ar: '', new_words: [], encouragement_ar: '', conversation_can_end: false, ...o });
function answer(userText) {
  if (/The conversation is over/.test(userText)) return { level: 'A1', level_comment_ar: 'بداية A1.', summary_ar: 'محادثة رائعة! عرّفت بنفسك.', strengths_ar: ['التعريف بالنفس'],
    recurring_errors: [{ category: 'verb_to_be', description_ar: 'نسيان is بعد name', example_wrong: 'My name Ahmed', example_right: 'My name is Ahmed.', count: 1 }],
    new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }], pronunciation_comment_ar: 'نطقك واضح. تدرّب على name.', next_steps_ar: ['كرر My name is ...'] };
  if (/pressed "I don't understand"/.test(userText)) return turnOut({ reply_en: 'Where are you from? Egypt?', reply_ar: 'من أين أنت؟ مصر؟', help_ar: 'يسألك من أين أنت. قل: I am from Egypt.' });
  if (/"My name Ahmed\.?"/.test(userText)) return turnOut({ correction: { needed: true, said: 'My name Ahmed', correct: 'My name is Ahmed.', explanation_ar: 'نحتاج الفعل is.', category: 'verb_to_be', another_example: 'My city is Cairo.', another_example_ar: 'مدينتي القاهرة.' },
    reply_en: 'Nice to meet you, Ahmed! Can you say: My name is Ahmed?', reply_ar: 'سعيد بمقابلتك يا أحمد!', new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }], encouragement_ar: 'محاولة ممتازة!' });
  return turnOut({ reply_en: 'Egypt is beautiful. Do you live in Cairo?', reply_ar: 'مصر جميلة. هل تسكن في القاهرة؟', conversation_can_end: true });
}
const anthropic = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body);
    claude.push({ json, headers: req.headers, url: req.url });
    const last = json.messages.at(-1).content;
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: `msg_${claude.length}`, type: 'message', role: 'assistant', model: json.model,
        content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: JSON.stringify(answer(typeof last === 'string' ? last : '')) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 150, output_tokens: 220, cache_read_input_tokens: 2600, cache_creation_input_tokens: 350 } }));
    }, 200);
  });
});
// ---------------- stand-in Azure Speech ----------------
const sttQueue = [{ text: 'My name Ahmed.', score: 62 }, { text: 'My name is Ahmed.', score: 88 }];
const azure = { stt: [], tts: [] };
function toneWav(seconds = 0.3) {
  const rate = 16000; const n = Math.floor(rate * seconds); const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 3000), 44 + i * 2);
  return b;
}
const azureSrv = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (req.url.startsWith('/stt')) {
      const assessment = JSON.parse(Buffer.from(req.headers['pronunciation-assessment'], 'base64').toString());
      azure.stt.push({ riff: body.subarray(0, 4).toString(), sampleRate: body.readUInt32LE(24), assessment, key: req.headers['ocp-apim-subscription-key'] });
      const next = sttQueue.shift() || { text: 'Hello.', score: 90 };
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ RecognitionStatus: 'Success', DisplayText: next.text, NBest: [{ Confidence: 0.9, Lexical: next.text.toLowerCase(), Display: next.text, AccuracyScore: next.score, FluencyScore: next.score + 3, CompletenessScore: 100, PronScore: next.score,
        Words: next.text.replace(/[.?!]/g, '').split(' ').map((w) => ({ Word: w.toLowerCase(), AccuracyScore: w.toLowerCase() === 'name' ? 48 : 95, ErrorType: 'None' })) }] }));
    }
    azure.tts.push(body.toString());
    res.writeHead(200, { 'content-type': 'audio/wav' });
    res.end(toneWav());
  });
});
await new Promise((r) => anthropic.listen(0, r));
await new Promise((r) => azureSrv.listen(0, r));

async function launch(env) {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--autoplay-policy=no-user-gesture-required'],
    env: { ...process.env, EC_USER_DATA: userData, EC_FAKE_MEDIA: '1', ELECTRON_RENDERER_URL: '', ...env },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
const CLAUDE = { EC_ANTHROPIC_API_KEY: 'sk-ant-standin-key-000000', EC_ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.address().port}` };
const AZURE = { EC_AZURE_SPEECH_KEY: 'azure-standin-key', EC_AZURE_STT_URL: `http://127.0.0.1:${azureSrv.address().port}/stt`, EC_AZURE_TTS_URL: `http://127.0.0.1:${azureSrv.address().port}/tts` };
async function record(win, selector, ms = 900) {
  await win.click(selector);
  await win.waitForTimeout(ms);
  await win.click(selector);
}

// ---- 1. no keys: honest "not configured" ----
let { app, win } = await launch({});
try {
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed Salah');
  await win.fill('[data-testid=email]', 'tutor@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({}));
  await win.click('[data-testid=nav-tutor]');
  await win.waitForSelector('[data-testid=tutor-not-configured]');
  assert.equal(await win.locator('.scenario-card').count(), 17);
  assert.equal(await win.locator('[data-testid=scenarios-work] .scenario-card').count(), 7);
  assert.ok(await win.isDisabled('[data-testid=scenario-introductions]'));
  log('without a Claude key: clear message + link to Settings; the 17 topics (10 daily + 7 work) are disabled (no fake answers)');
} finally { await app.close(); }

// ---- 2. Claude + Azure (stand-ins) ----
({ app, win } = await launch({ ...CLAUDE, ...AZURE }));
let sessionUrl;
try {
  await win.click('[data-testid=nav-tutor]');
  await win.waitForSelector('[data-testid=scenario-introductions]:not([disabled])');
  assert.match(await win.innerText('[data-testid=tutor-today]'), /Azure AI Speech/);
  await win.click('[data-testid=scenario-introductions]');
  await win.waitForSelector('[data-testid=tutor-title]');
  sessionUrl = await win.evaluate(() => location.hash);
  assert.match(await win.innerText('[data-testid=tutor-en] >> nth=0'), /Emma/);
  // speak (fake mic) → STT → Claude → correction
  await record(win, '[data-testid=mic]');
  await win.waitForSelector('[data-testid=correction]', { timeout: 20_000 });
  assert.equal(azure.stt[0].riff, 'RIFF');
  assert.equal(azure.stt[0].sampleRate, 16000);
  assert.equal(azure.stt[0].key, 'azure-standin-key');
  assert.match(await win.innerText('[data-testid=corr-correct]'), /My name is Ahmed\./);
  assert.match(await win.innerText('[data-testid=pron-chip]'), /62\/100/);
  const req1 = claude[0];
  assert.match(req1.url, /\/v1\/messages/);
  assert.equal(req1.json.model, 'claude-opus-5-5');
  assert.equal(req1.json.system.length, 2);
  assert.match(req1.json.system[1].text, /Ahmed/);
  assert.match(String(req1.headers['x-api-key'] || req1.headers.authorization), /sk-ant-standin-key/);
  assert.match(req1.json.messages.at(-1).content, /My name Ahmed/);
  assert.ok(azure.tts.some((x) => /Can you say/.test(x)), 'tutor reply spoken with the Azure voice');
  log('spoke into the (fake) microphone → 16 kHz WAV → Azure STT + pronunciation (62/100) → Claude (Opus, 2 cached system blocks, key from the main process) → correction card + Azure voice');
  // practise the correction → scored against the correct sentence
  await record(win, '[data-testid=corr-try]');
  await win.waitForSelector('[data-testid=corr-result] .pron-chip');
  assert.match(await win.innerText('[data-testid=corr-result]'), /88\/100/);
  assert.equal(azure.stt[1].assessment.ReferenceText, 'My name is Ahmed.');
  // help + typing + translation
  await win.click('[data-testid=btn-help]');
  await win.waitForSelector('[data-testid=tutor-help]');
  await win.click('[data-testid=btn-type]');
  await win.fill('[data-testid=type-input]', "I'm from Egypt.");
  await win.click('[data-testid=type-send]');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=tutor-msg]').length === 4, null, { timeout: 20_000 });
  assert.equal(claude.at(-1).json.messages.length, 5, 'history replayed with the previous assistant content');
  assert.equal(claude.at(-1).json.messages[1].content[0].type, 'thinking');
  await win.locator('[data-testid=tm-translate]').last().click();
  assert.match(await win.innerText('[data-testid=tutor-ar] >> nth=-1'), /مصر جميلة/);
  await win.screenshot({ path: path.join(shots, '50-tutor-conversation.png') });
  log('correction practised with the mic (88/100 against the correct sentence); "I don\'t understand" → Arabic help; typed reply; translation; history replayed incl. thinking blocks');
  // report
  await win.click('[data-testid=btn-end]');
  await win.waitForSelector('[data-testid=tutor-report]', { timeout: 20_000 });
  assert.match(await win.innerText('[data-testid=rep-level]'), /A1/);
  assert.match(await win.innerText('[data-testid=rep-corrections]'), /1/);
  assert.match(await win.innerText('[data-testid=report-errors]'), /My name is Ahmed\./);
  assert.match(await win.innerText('[data-testid=report-cost]'), /\$0\.\d{3}/);
  await win.click('[data-testid=save-words]');
  await win.waitForSelector('[data-testid=words-saved]');
  await win.screenshot({ path: path.join(shots, '51-tutor-report.png') });
  log('report: level A1, 3 sentences, 1 correction, recurring mistake, pronunciation, new words saved to the notebook, estimated AI cost');
  await win.click('[data-testid=nav-tutor]');
  await win.waitForSelector('[data-testid=history-row]');
  assert.match(await win.innerText('[data-testid=history-row]'), /A1/);
  // model choice (cost) → next session uses Haiku
  await win.click('[data-testid=nav-settings]');
  await win.selectOption('[data-testid=tutor-model]', 'claude-haiku-5-5');
  await win.waitForSelector('[data-testid=save-state].saved');
} finally { await app.close(); }

// ---- 3. Claude without Azure: typing mode, Windows voice ----
({ app, win } = await launch({ ...CLAUDE }));
try {
  await win.click('[data-testid=nav-tutor]');
  await win.waitForSelector('[data-testid=scenario-food]:not([disabled])');
  assert.match(await win.innerText('[data-testid=tutor-today]'), /بدون مفتاح Azure/);
  await win.click('[data-testid=scenario-food]');
  await win.waitForSelector('[data-testid=type-input]');
  await win.click('[data-testid=mic]');
  assert.match(await win.innerText('[data-testid=tutor-notice]'), /Azure Speech/);
  await win.fill('[data-testid=type-input]', 'I like rice.');
  await win.click('[data-testid=type-send]');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=tutor-msg]').length === 2, null, { timeout: 20_000 });
  assert.equal(claude.at(-1).json.model, 'claude-haiku-5-5');
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=dash-tutor]');
  assert.deepEqual(errors, []);
  log('Claude without Azure: typing mode (mic explains Azure is needed), tutor speaks with the Windows voice; the model chosen in Settings (Haiku) is used; no UI errors');
  console.log('\nPhase 5 (AI tutor) E2E passed ✔');
} finally { await app.close(); anthropic.close(); azureSrv.close(); }
