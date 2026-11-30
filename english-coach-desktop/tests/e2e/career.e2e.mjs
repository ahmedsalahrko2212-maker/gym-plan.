// E2E for phase 7: professional English (career) and the smart coach, in the real program.
// Claude is a local stand-in (same REST shape) for the email feedback and the work role-play.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-career-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

// answer keys computed from the program's own data modules (the UI never gets them before checking)
const out = path.join(userData, 'keys.cjs');
buildSync({ stdin: { contents: "export { unitQuiz, trackQuiz } from './src/main/career'; export { UNITS, TRACKS } from './src/main/data/professional';", resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: out, external: ['electron'], logLevel: 'error' });
const K = require(out);

// ---------- Claude stand-in ----------
const claude = [];
const anthropic = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body);
    claude.push(json);
    const sys = json.system.map((s) => s.text).join('\n');
    const outp = /work emails/.test(sys)
      ? { score: 76, corrected: 'Dear Mr. Lee,\nI would like a day off on Thursday.', feedback_ar: 'رسالة واضحة ومهذبة. انتبه لحرف I الكبير.', mistakes: [{ wrong: 'i need', right: 'I need', explanation_ar: 'الضمير I يُكتب دائماً بحرف كبير.' }], useful_phrase: { en: 'I am writing to ask for ...', ar: 'أكتب لأطلب ...' } }
      : { understood: true, correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' }, reply_en: 'Nice! What are you working on this week?', reply_ar: 'رائع! على ماذا تعمل هذا الأسبوع؟', help_ar: '', new_words: [], encouragement_ar: '', conversation_can_end: false };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: `msg_${claude.length}`, type: 'message', role: 'assistant', model: json.model, content: [{ type: 'text', text: JSON.stringify(outp) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 100, output_tokens: 120 } }));
  });
});
await new Promise((r) => anthropic.listen(0, r));
const CLAUDE = { EC_ANTHROPIC_API_KEY: 'sk-ant-standin-key-000000', EC_ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.address().port}` };

async function launch(env = {}) {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, EC_FAKE_MEDIA: '1', ELECTRON_RENDERER_URL: '', ...env },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
async function answerQuiz(win, quiz, wrongFirst = false) {
  const items = win.locator('[data-testid=cq-item]');
  assert.equal(await items.count(), quiz.length);
  for (let i = 0; i < quiz.length; i++) {
    const pick = wrongFirst && i === 0 ? (quiz[i].answer + 1) % quiz[i].options.length : quiz[i].answer;
    await items.nth(i).locator('[data-testid=cq-option]').nth(pick).click();
  }
  await win.click('[data-testid=cq-submit]');
  await win.waitForSelector('[data-testid=cq-result]');
}

let { app, win } = await launch();
try {
  // account + placement
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed Salah');
  await win.fill('[data-testid=email]', 'career@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({}));
  await win.click('[data-testid=nav-home]');
  // ---- smart coach on the home page ----
  await win.click('[data-testid=nav-lessons]');
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=coach]');
  assert.match(await win.innerText('[data-testid=coach-level]'), /مبتدئ/);
  assert.match(await win.innerText('[data-testid=coach-listening]'), /لا توجد بيانات بعد/);
  await win.waitForSelector('[data-testid=coach-item-lesson]');
  await win.waitForSelector('[data-testid=coach-item-listening]');
  await win.waitForSelector('[data-testid=coach-item-career]');
  await win.screenshot({ path: path.join(shots, '70-coach.png') });
  await win.click('[data-testid=coach-go-listening]');
  await win.waitForSelector('[data-testid=video-title], video', { timeout: 15_000 });
  assert.match(await win.evaluate(() => location.hash), /#\/videos\/[a-z]/);
  log('home: smart coach — content level from placement (beginner), skills honestly "no data yet", personalised plan (lesson, listening video, voice, career); plan items open their pages');

  // ---- career: field, words to notebook, terms, dialogue, quiz ----
  await win.click('[data-testid=nav-career]');
  await win.waitForSelector('[data-testid=career-current]');
  assert.match(await win.innerText('[data-testid=career-current-title]'), /العامة/);
  assert.equal(await win.locator('.track-card').count(), 4);
  assert.equal(await win.locator('.unit-card').count(), 8);
  await win.click('[data-testid=choose-tech]');
  await win.waitForSelector('[data-testid=field-saved]');
  assert.match(await win.innerText('[data-testid=career-current-title]'), /التقنية/);
  await win.screenshot({ path: path.join(shots, '71-career.png') });
  await win.click('[data-testid=open-current-track]');
  await win.waitForSelector('[data-testid=pro-word]');
  assert.equal(await win.locator('[data-testid=pro-word]').count(), 12);
  await win.locator('[data-testid=save-word]').first().click();
  await win.waitForSelector('[data-testid=career-msg]');
  assert.equal(await win.locator('[data-testid=in-notebook]').count(), 1);
  await win.click('[data-testid=save-all]');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=in-notebook]').length === 12);
  assert.match(await win.innerText('[data-testid=career-msg]'), /11/);
  await win.click('[data-testid=ctab-terms]');
  await win.waitForSelector('[data-testid=phrase-list]');
  await win.click('[data-testid=ctab-dialogue]');
  await win.waitForSelector('[data-testid=dialogue-line]');
  await win.click('[data-testid=ctab-quiz]');
  const tq = K.trackQuiz(K.TRACKS.find((t) => t.id === 'tech'));
  await answerQuiz(win, tq);
  assert.match(await win.innerText('[data-testid=cq-result]'), /100%/);
  // the words are in the notebook (spaced repetition) and never in daily sets
  const nb = await win.evaluate(async () => (await window.coach.words.notebook({ topic: 'work' })).data.words.length);
  assert.equal(nb, 12);
  log('career: 4 fields, chose "Technology" (saved); 12 specialised words → notebook (SRS); work terms, dialogue; track quiz checked in the main process (100%)');

  // ---- communication unit: phrases, dialogue, quiz (wrong → retry → pass), role-play needs a key ----
  await win.click('[data-testid=nav-career]');
  await win.click('[data-testid=unit-colleagues]');
  await win.waitForSelector('[data-testid=phrase-list]');
  await win.click('[data-testid=ctab-quiz]');
  const uq = K.unitQuiz(K.UNITS[0]);
  const wrongAll = uq.map((q) => ({ ...q, answer: (q.answer + 1) % q.options.length }));
  await answerQuiz(win, wrongAll);
  assert.match(await win.innerText('[data-testid=cq-result]'), /تحتاج 70%/);
  await win.click('[data-testid=cq-retry]');
  await answerQuiz(win, uq);
  assert.match(await win.innerText('[data-testid=cq-result]'), /أكملت/);
  await win.click('[data-testid=ctab-roleplay]');
  await win.waitForSelector('[data-testid=roleplay-no-ai]');
  assert.ok(await win.isDisabled('[data-testid=start-roleplay]'));
  await win.click('[data-testid=nav-career]');
  await win.waitForSelector('[data-testid=unit-colleagues] [data-testid=unit-status]');
  assert.match(await win.innerText('[data-testid=unit-colleagues] [data-testid=unit-status]'), /مكتملة/);
  assert.match(await win.innerText('[data-testid=career-next]'), /الاجتماعات/);
  log('unit "Talking with colleagues": phrases; quiz 0% → try again → passed → unit completed, "next" moves to Meetings; voice role-play honestly needs a Claude key');

  // ---- email without a key: rule checks only ----
  await win.click('[data-testid=unit-emails]');
  await win.click('[data-testid=ctab-writing]');
  await win.fill('[data-testid=email-text]', 'hello mr lee\ni need day off on thursday');
  await win.click('[data-testid=email-send]');
  await win.waitForSelector('[data-testid=writing-result]');
  assert.match(await win.innerText('[data-testid=check-closing]'), /✗/);
  assert.equal(await win.locator('[data-testid=ai-feedback]').count(), 0);
  log('email without a Claude key: automatic checks (greeting ✓, closing ✗, capitals ✗ …) and a score; no fake AI feedback');
} finally { await app.close(); }

// ---- with Claude (stand-in): email feedback + work role-play ----
({ app, win } = await launch(CLAUDE));
try {
  await win.click('[data-testid=nav-career]');
  await win.click('[data-testid=unit-emails]');
  await win.click('[data-testid=ctab-writing]');
  await win.fill('[data-testid=email-text]', 'Dear Mr. Lee,\nI am writing to ask for a day off on Thursday. I have a family appointment in the morning. I will finish my tasks before Thursday.\nCould you please tell me if this is OK?\nThank you for your help.\nBest regards,\nAhmed');
  await win.click('[data-testid=email-send]');
  await win.waitForSelector('[data-testid=ai-feedback]', { timeout: 20_000 });
  assert.match(await win.innerText('[data-testid=writing-score]'), /88\/100/, 'average of rules 100 and Claude 76');
  assert.match(await win.innerText('[data-testid=ai-feedback]'), /الضمير I/);
  assert.match(claude.at(-1).messages[0].content, /<email>/);
  await win.waitForSelector('[data-testid=task-day-off] .tag-done');
  await win.screenshot({ path: path.join(shots, '72-email-feedback.png') });
  log('email with Claude: score 88 = rules (100) + Claude (76) / 2; corrected version, mistakes, useful phrase; task marked passed; history kept');
  await win.click('[data-testid=nav-career]');
  await win.click('[data-testid=unit-meetings]');
  await win.click('[data-testid=ctab-roleplay]');
  await win.click('[data-testid=start-roleplay]');
  await win.waitForSelector('[data-testid=tutor-title]');
  assert.match(await win.innerText('[data-testid=tutor-en] >> nth=0'), /working on this week/);
  await win.click('[data-testid=nav-tutor]');
  await win.waitForSelector('[data-testid=scenarios-work]');
  assert.equal(await win.locator('[data-testid=scenarios-work] .scenario-card').count(), 7);
  log('work role-play "Team meeting" starts a voice session with the AI tutor; the tutor page lists 7 work situations');
  // ---- coach caps new words while forgetting ----
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=coach]');
  const wdb = new DatabaseSync(path.join(userData, 'english-coach.db'));
  wdb.exec('UPDATE profiles SET words_per_day = 8; UPDATE user_words SET last_result = 0'); // the 12 saved work words are now "forgotten"
  wdb.close();
  await win.click('[data-testid=nav-words]');
  await win.waitForSelector('[data-testid=coach-cap-words]');
  assert.match(await win.innerText('[data-testid=coach-cap-words]'), /5/);
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=coach-cap]');
  assert.match(await win.innerText('[data-testid=coach-memory]'), /يحتاج تدريباً/);
  await win.waitForSelector('[data-testid=coach-item-review].cp-item.focus');
  await win.click('[data-testid=lang-toggle]');
  await win.waitForSelector('text=Your smart coach');
  await win.click('[data-testid=lang-toggle]');
  assert.deepEqual(errors, []);
  log('forgetting 12 words → coach: memory "needs practice", review first in the plan, new words today capped at 5 (setting 8); Arabic/English; no UI errors');
  console.log('\nPhase 7 (career + smart coach) E2E passed ✔');
} finally { await app.close(); anthropic.close(); }
