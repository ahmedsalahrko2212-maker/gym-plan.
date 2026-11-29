// E2E for the AI voice tutor (phase 5). Run `npm run build` first.
//
// The real app server runs against local stand-ins for Anthropic and Azure (same REST shapes), because no API keys
// are configured in this environment. Chromium's fake microphone produces real audio, so recording → WAV → upload →
// recognition → Claude → voice → correction → report is exercised end to end.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'e2e', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

// ---------------- stand-in Anthropic: answers like a beginner tutor would ----------------
const claudeCalls = [];
const turnOut = (o) => ({
  understood: true,
  correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' },
  help_ar: '', new_words: [], encouragement_ar: '', conversation_can_end: false, ...o,
});
function tutorReply(userText) {
  if (/The conversation is over/.test(userText)) {
    return {
      level: 'A1', level_comment_ar: 'أنت في بداية مستوى A1: تكوّن جملاً قصيرة صحيحة.', summary_ar: 'محادثة رائعة! عرّفت بنفسك وقلت من أين أنت.',
      strengths_ar: ['التحية والتعريف بالنفس', 'الشجاعة في المحاولة'],
      recurring_errors: [{ category: 'verb_to_be', description_ar: 'نسيان الفعل is بعد name', example_wrong: 'My name Ahmed', example_right: 'My name is Ahmed.', count: 1 }],
      new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }, { en: 'from', ar: 'من (مكان)' }],
      pronunciation_comment_ar: 'نطقك واضح بشكل عام. تدرّب على كلمة name.', next_steps_ar: ['قل جملة «My name is ...» خمس مرات', 'جرّب سيناريو «الحديث عن نفسي»'],
    };
  }
  if (/pressed "I don't understand"/.test(userText)) return turnOut({ reply_en: 'Where are you from? Egypt?', reply_ar: 'من أين أنت؟ مصر؟', help_ar: 'يسألك من أين أنت. يمكنك أن تقول: I am from Egypt.' });
  if (/"My name Ahmed"/.test(userText)) {
    return turnOut({
      correction: { needed: true, said: 'My name Ahmed', correct: 'My name is Ahmed.', explanation_ar: 'في الإنجليزية نحتاج الفعل is بين name واسمك.', category: 'verb_to_be', another_example: 'My city is Cairo.', another_example_ar: 'مدينتي القاهرة.' },
      reply_en: 'Nice to meet you, Ahmed! Can you say: My name is Ahmed?', reply_ar: 'سعيد بمقابلتك يا أحمد! هل يمكنك أن تقول: My name is Ahmed؟',
      new_words: [{ en: 'nice to meet you', ar: 'سعيد بمقابلتك' }], encouragement_ar: 'محاولة ممتازة!',
    });
  }
  if (/"My name is Ahmed\."/.test(userText)) return turnOut({ reply_en: 'Perfect! Where are you from?', reply_ar: 'ممتاز! من أين أنت؟', encouragement_ar: 'رائع، صحيحة تماماً!' });
  return turnOut({ reply_en: 'Egypt is beautiful. Do you live in Cairo?', reply_ar: 'مصر جميلة. هل تسكن في القاهرة؟', new_words: [{ en: 'beautiful', ar: 'جميل' }], conversation_can_end: true });
}
const anthropic = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body);
    claudeCalls.push(json);
    const last = json.messages.at(-1).content;
    const out = tutorReply(typeof last === 'string' ? last : '');
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: `msg_${claudeCalls.length}`, type: 'message', role: 'assistant', model: json.model,
        content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 150, output_tokens: 220, cache_read_input_tokens: 2600, cache_creation_input_tokens: 350 } }));
    }, 300);
  });
});

// ---------------- stand-in Azure Speech ----------------
const sttQueue = [];
const azureCalls = { stt: [], tts: [] };
function toneWav(seconds = 0.4) {
  const rate = 16000; const n = Math.floor(rate * seconds); const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 3000), 44 + i * 2);
  return b;
}
const azure = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (req.url.startsWith('/stt')) {
      const assessment = JSON.parse(Buffer.from(req.headers['pronunciation-assessment'], 'base64').toString());
      azureCalls.stt.push({ bytes: body.length, riff: body.subarray(0, 4).toString(), sampleRate: body.readUInt32LE(24), assessment });
      const next = sttQueue.shift() || { text: 'Hello.', score: 90 };
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ RecognitionStatus: 'Success', DisplayText: next.text,
        NBest: [{ Confidence: 0.9, Lexical: next.text.toLowerCase(), Display: next.text, AccuracyScore: next.score, FluencyScore: next.score + 3, CompletenessScore: 100, PronScore: next.score,
          Words: next.text.replace(/[.?!]/g, '').split(' ').map((w) => ({ Word: w.toLowerCase(), AccuracyScore: w.toLowerCase() === 'name' ? 48 : 95, ErrorType: w.toLowerCase() === 'name' ? 'Mispronunciation' : 'None' })) }] }));
    }
    azureCalls.tts.push(body.toString());
    res.writeHead(200, { 'content-type': 'audio/wav' });
    res.end(toneWav());
  });
});

await new Promise((r) => anthropic.listen(0, r));
await new Promise((r) => azure.listen(0, r));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-tutor-'));
const PORT = 3460;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, stdio: 'inherit',
  env: {
    ...process.env, PORT: String(PORT), DB_PATH: path.join(tmp, 'e2e.db'), JWT_SECRET: 'e2e', TTS_CACHE_DIR: path.join(tmp, 'tts'),
    ANTHROPIC_API_KEY: 'stand-in-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.address().port}`,
    AZURE_SPEECH_KEY: 'stand-in-key', AZURE_STT_URL: `http://127.0.0.1:${azure.address().port}/stt`, AZURE_TTS_URL: `http://127.0.0.1:${azure.address().port}/tts`,
  },
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

const errors = [];
let step = '';
const log = (s) => { step = s; console.log(`  ✓ ${s}`); };
async function newUser(ctx, name, email) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${BASE}/login`);
  assert.equal((await page.request.post(`${BASE}/api/auth/register`, { data: { name, email, password: 'password123' } })).status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } });
  return page;
}
async function speakIntoMic(page, sttText, score) {
  sttQueue.push({ text: sttText, score });
  await page.click('[data-testid=mic]');
  await page.waitForFunction(() => document.querySelector('[data-testid=mic]').classList.contains('recording'));
  await page.waitForTimeout(1300); // the learner talks; nobody interrupts
  await page.click('[data-testid=mic]');
}
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
try {
  // ======================= Desktop =======================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['microphone'] });
  const page = await newUser(ctx, 'Ahmed Salah', 'tutor@test.com');

  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=dash-tutor]');
  assert.match(await page.innerText('[data-testid=dash-tutor]'), /0 من 20/);
  await page.click('[data-testid=dash-tutor-open]');
  await page.waitForSelector('[data-testid=scenario-introductions]');
  assert.equal(await page.locator('.scenario-card').count(), 17, '10 daily + 7 work scenarios');
  assert.equal(await page.locator('[data-testid=tutor-not-configured]').count(), 0);
  await page.screenshot({ path: path.join(shots, '80-tutor-home.png'), fullPage: true });
  log('dashboard → AI tutor: 10 scenarios, 0/20 minutes today');

  await page.click('[data-testid=scenario-introductions]');
  await page.waitForURL(/\/tutor\/\d+$/);
  await page.waitForSelector('[data-testid=tutor-msg]');
  assert.equal(await page.innerText('[data-testid=tutor-en]'), "Hi! I'm Emma. What's your name?");
  await page.click('[data-testid=tm-translate]');
  assert.equal(await page.innerText('[data-testid=tutor-ar]'), 'مرحباً! أنا إيما. ما اسمك؟');
  const ttsBefore = azureCalls.tts.length;
  await page.click('[data-testid=tm-repeat]');
  await page.click('[data-testid=tm-slow]');
  await page.waitForFunction((n) => true, ttsBefore);
  await page.waitForTimeout(500);
  assert.ok(azureCalls.tts.length >= ttsBefore + 2, 'repeat + slow played through Azure TTS');
  assert.ok(azureCalls.tts.some((x) => x.includes('rate="-35%"') && x.includes('Emma')), 'slow version requested');
  log('opener shown; translation, repeat and slow replay work (Azure neural voice, slow rate −35%)');

  // ---- speak (fake mic) with a mistake ----
  await speakIntoMic(page, 'My name Ahmed', 74);
  await page.waitForSelector('[data-testid=correction]', { timeout: 20_000 });
  const stt1 = azureCalls.stt.at(-1);
  assert.equal(stt1.riff, 'RIFF');
  assert.equal(stt1.sampleRate, 16000);
  assert.ok(stt1.bytes > 16000, `real recorded audio (${stt1.bytes} bytes)`);
  assert.equal(stt1.assessment.ReferenceText, '');
  assert.equal(await page.locator('[data-testid=learner-msg]').first().innerText().then((x) => x.includes('My name Ahmed')), true);
  assert.equal(await page.innerText('[data-testid=corr-said]'), 'My name Ahmed');
  assert.equal(await page.innerText('[data-testid=corr-correct]'), 'My name is Ahmed.');
  assert.match(await page.innerText('[data-testid=corr-why]'), /نحتاج الفعل is/);
  assert.match(await page.innerText('[data-testid=correction]'), /My city is Cairo\./);
  assert.match(await page.innerText('[data-testid=tutor-msg] >> nth=1'), /Can you say: My name is Ahmed\?/);
  await page.locator('[data-testid=pron-chip]').first().click();
  assert.equal(await page.locator('.pw.weak').first().innerText(), 'name');
  const turnReq = claudeCalls.at(-1);
  assert.equal(turnReq.model, 'claude-opus-5-5');
  assert.match(turnReq.system[1].text, /Learner level: Pre-A1/);
  assert.match(turnReq.messages.at(-1).content, /low words: name \(48\)/);
  await page.screenshot({ path: path.join(shots, '81-tutor-correction.png'), fullPage: true });
  log(`mic → ${stt1.bytes} bytes of 16 kHz WAV → recognised "My name Ahmed" → correction card (said / correct / Arabic why / another example) + pronunciation 74/100 with weak word "name"`);

  // ---- practise the correct sentence: scripted pronunciation assessment ----
  sttQueue.push({ text: 'My name is Ahmed.', score: 92 });
  await page.click('[data-testid=corr-try]');
  await page.waitForTimeout(1200);
  await page.click('[data-testid=corr-try]');
  await page.waitForSelector('[data-testid=corr-result]');
  assert.match(await page.innerText('[data-testid=corr-result]'), /92\/100/);
  assert.equal(azureCalls.stt.at(-1).assessment.ReferenceText, 'My name is Ahmed.');
  log('"try saying it": scored against the correct sentence → 92/100');

  // ---- repeat correctly in the conversation ----
  await speakIntoMic(page, 'My name is Ahmed.', 90);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=tutor-msg]').length === 3, null, { timeout: 20_000 });
  assert.match(await page.locator('[data-testid=tutor-en]').nth(2).innerText(), /Perfect! Where are you from\?/);
  assert.match(claudeCalls.at(-1).messages.at(-1).content, /They were asked to repeat: "My name is Ahmed\."/);
  log('learner repeats the corrected sentence → tutor praises and asks ONE new question');

  // ---- "I don't understand" ----
  await page.click('[data-testid=btn-help]');
  await page.waitForSelector('[data-testid=tutor-help]');
  assert.match(await page.innerText('[data-testid=tutor-help]'), /يمكنك أن تقول: I am from Egypt/);
  log('"I don\'t understand" → simpler question + Arabic help');

  // ---- slow mode + typing ----
  await page.click('[data-testid=btn-slow]');
  const ttsN = azureCalls.tts.length;
  await page.click('[data-testid=btn-type]');
  await page.fill('[data-testid=type-input]', 'I am from Egypt.');
  await page.click('[data-testid=type-send]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=tutor-msg]').length === 5, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  assert.ok(azureCalls.tts.slice(ttsN).some((x) => x.includes('rate="-35%"') && x.includes('Egypt is beautiful')), 'slow mode applies to new replies');
  log('"speak slowly" mode → new replies are spoken at the slow rate; typing works as a fallback');

  // ---- end → report ----
  await page.click('[data-testid=btn-end]');
  await page.waitForSelector('[data-testid=tutor-report]', { timeout: 20_000 });
  const txt = async (id) => page.innerText(`[data-testid=rep-${id}] .stat-value`);
  assert.equal(await txt('sentences'), '3');
  assert.equal(await txt('corrections'), '1');
  assert.equal(await txt('level'), 'A1');
  assert.match(await txt('pron'), /^8\d\/100$/);
  assert.match(await page.innerText('[data-testid=report-errors]'), /نسيان الفعل is/);
  assert.match(await page.innerText('[data-testid=report-pron]'), /name/);
  assert.match(await page.innerText('[data-testid=report-summary]'), /محادثة رائعة/);
  await page.click('[data-testid=save-words]');
  await page.waitForSelector('text=أُضيفت');
  await page.screenshot({ path: path.join(shots, '82-tutor-report.png'), fullPage: true });
  log('report: 3 sentences, 1 correction, recurring mistake, pronunciation score + weak words, level A1, new words saved to notebook');

  // ---- saved history ----
  await page.goto(`${BASE}/tutor`);
  await page.waitForSelector('[data-testid=history-row]');
  assert.match(await page.innerText('[data-testid=history-row]'), /A1/);
  await page.click('[data-testid=history-row]');
  await page.waitForSelector('[data-testid=tutor-report]');
  assert.equal(await page.locator('[data-testid=learner-msg]').count(), 4);
  assert.equal(await page.locator('[data-testid=dock]').count(), 0);
  log('conversation saved: listed in history and reopens with the full transcript and report');

  await page.click('[data-testid=lang-toggle]');
  await page.waitForSelector('text=Conversation report');
  await page.click('[data-testid=lang-toggle]');
  log('English interface works on the tutor pages');
  await ctx.close();

  // ======================= Mobile =======================
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const mctx = await browser.newContext({ ...devices[device], permissions: ['microphone'] });
    const m = await newUser(mctx, 'Mona', `t-${device.replace(/\W/g, '')}@test.com`);
    await m.goto(`${BASE}/tutor`);
    await m.waitForSelector('[data-testid=scenario-restaurant]');
    await noOverflow(m, 'tutor home');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '90-mobile-tutor-home.png'), fullPage: true });
    await m.locator('[data-testid=scenario-restaurant]').tap();
    await m.waitForSelector('[data-testid=tutor-msg]');
    // the mic dock sits above the bottom navigation
    const dock = await m.locator('[data-testid=dock]').boundingBox();
    const nav = await m.locator('.bottomnav').boundingBox();
    assert.ok(dock.y + dock.height <= nav.y + 1, `dock above bottom nav (dock ${dock.y}+${dock.height}, nav ${nav.y}+${nav.height})`);
    sttQueue.push({ text: 'My name Ahmed', score: 70 });
    await m.locator('[data-testid=mic]').tap();
    await m.waitForFunction(() => document.querySelector('[data-testid=mic]').classList.contains('recording'));
    await m.waitForTimeout(1200);
    await m.locator('[data-testid=mic]').tap();
    await m.waitForSelector('[data-testid=correction]', { timeout: 20_000 });
    await noOverflow(m, 'conversation');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '91-mobile-tutor-chat.png') });
    log(`${device}: record with the mic, get the correction card, dock above the nav bar, no horizontal scroll`);
    await mctx.close();
  }

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log(`\nTutor E2E: all checks passed (Claude stand-in calls: ${claudeCalls.length}, Azure STT: ${azureCalls.stt.length}, Azure TTS: ${azureCalls.tts.length})`);
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  anthropic.close(); azure.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
