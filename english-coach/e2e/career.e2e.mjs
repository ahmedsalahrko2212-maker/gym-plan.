// E2E for phase 7: professional English (fields, words → notebook, dialogues, quizzes, voice role-play, emails),
// the smart coach on the dashboard, cross-device sync, password change, and mobile/desktop layout.
// Run `npm run build` first. Claude is replaced by a local stand-in (no API key here).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { unitQuiz, trackQuiz } from '../server/src/career.js';
import { UNITS, TRACKS } from '../server/src/data/professional.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'e2e', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

// ---------------- stand-in Claude ----------------
const claudeCalls = [];
const anthropic = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const json = JSON.parse(body);
    claudeCalls.push(json);
    const writing = JSON.stringify(json.system).includes('writing teacher');
    const out = writing
      ? { score: 78, corrected: 'Dear Mr. Lee,\nI am writing to ask for a day off on Thursday. I have a doctor appointment.\nThank you for your help.\nBest regards,\nAhmed', feedback_ar: 'رسالة واضحة ومهذبة! انتبه: الضمير I يُكتب دائماً بحرف كبير.', mistakes: [{ wrong: 'i have', right: 'I have', explanation_ar: 'الضمير I حرف كبير دائماً.' }], useful_phrase: { en: 'I will finish my tasks before Thursday.', ar: 'سأنهي مهامي قبل الخميس.' } }
      : { correction: { needed: false, said: '', correct: '', explanation_ar: '', category: 'other', another_example: '', another_example_ar: '' }, reply_en: 'Sure. What is your number?', reply_ar: 'بالتأكيد. ما رقمك؟', help_ar: '', new_words: [], encouragement_ar: '', conversation_can_end: false };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: `msg_${claudeCalls.length}`, type: 'message', role: 'assistant', model: json.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 100, output_tokens: 100 } }));
  });
});
await new Promise((r) => anthropic.listen(0, r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-career-'));
const DB_PATH = path.join(tmp, 'e2e.db');
const PORT = 3471;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT), DB_PATH, JWT_SECRET: 'e2e', TTS_CACHE_DIR: path.join(tmp, 'tts'), ANTHROPIC_API_KEY: 'stand-in-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.address().port}`, AZURE_SPEECH_KEY: '' },
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}
const db = new DatabaseSync(DB_PATH);
const errors = [];
const log = (s) => console.log(`  ✓ ${s}`);
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};
const watch = (page) => {
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]/.test(m.text())) errors.push(`console: ${m.text()}`); });
};
async function answerQuiz(page, quiz, wrongEvery = 0) {
  const items = page.locator('[data-testid=cq-item]');
  assert.equal(await items.count(), quiz.length);
  for (let i = 0; i < quiz.length; i++) {
    const choice = wrongEvery && i % wrongEvery === 0 ? (quiz[i].answer + 1) % quiz[i].options.length : quiz[i].answer;
    await items.nth(i).locator('[data-testid=cq-option]').nth(choice).click();
  }
  await page.click('[data-testid=cq-submit]');
  await page.waitForSelector('[data-testid=cq-result]');
  return page.innerText('[data-testid=cq-result]');
}

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
try {
  // ================= desktop =================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(`${BASE}/login`);
  assert.equal((await page.request.post(`${BASE}/api/auth/register`, { data: { name: 'Ahmed Salah', email: 'career@test.com', password: 'password123' } })).status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } });
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('career@test.com').id;

  // ---- dashboard: smart coach + career strip ----
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=coach]');
  assert.match(await page.innerText('[data-testid=coach-level]'), /مبتدئ/);
  for (const k of ['listening', 'conversation', 'memory']) assert.match(await page.innerText(`[data-testid=coach-${k}]`), /لا توجد بيانات/);
  assert.ok(await page.locator('[data-testid=plan-lesson]').count() === 1);
  assert.ok(await page.locator('[data-testid=plan-listening]').count() === 1);
  assert.match(await page.innerText('[data-testid=career-strip]'), /إنجليزية العمل العامة/);
  await page.screenshot({ path: path.join(shots, '120-dashboard-coach.png'), fullPage: true });
  log('dashboard: smart coach (3 skills, content level, today\'s plan with links) + professional English strip');
  await page.click('[data-testid=plan-go-listening]');
  await page.waitForURL(/\/videos\/[a-z0-9-]+$/);
  log('plan item "extra listening" opens a real video at the learner\'s level');

  // ---- career home: choose a field ----
  await page.click('.topnav >> text=العمل');
  await page.waitForSelector('[data-testid=career-current]');
  assert.match(await page.innerText('[data-testid=career-current-title]'), /إنجليزية العمل العامة/);
  assert.equal(await page.locator('.unit-card').count(), 8);
  assert.equal(await page.locator('.track-card').count(), 4);
  await page.click('[data-testid=choose-tech]');
  await page.waitForSelector('[data-testid=field-saved]');
  assert.match(await page.innerText('[data-testid=career-current-title]'), /التقنية/);
  await page.screenshot({ path: path.join(shots, '121-career-home.png'), fullPage: true });
  log('career home: 4 field tracks + 8 communication units; switching the field to Technology is saved');

  // ---- track: words → notebook, terms, dialogue, quiz ----
  await page.click('[data-testid=open-current-track]');
  await page.waitForSelector('[data-testid=pro-word]');
  assert.equal(await page.locator('[data-testid=pro-word]').count(), 12);
  assert.ok(await page.isVisible('[data-testid=is-current]'));
  await page.locator('[data-testid=pro-word]').first().locator('[data-testid=save-word]').click();
  await page.waitForSelector('[data-testid=in-notebook]');
  await page.click('[data-testid=save-all]');
  await page.waitForSelector('[data-testid=career-msg]');
  assert.match(await page.innerText('[data-testid=career-msg]'), /11/);
  assert.equal(await page.locator('[data-testid=in-notebook]').count(), 12);
  assert.ok(await page.isDisabled('[data-testid=save-all]'));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM user_words WHERE user_id = ? AND source = 'career'").get(uid).n, 12);
  await page.screenshot({ path: path.join(shots, '122-track-words.png'), fullPage: true });
  await page.click('[data-testid=tab-terms]');
  assert.equal(await page.locator('.phrase-item').count(), 8);
  await page.click('[data-testid=tab-dialogue]');
  assert.equal(await page.locator('[data-testid=dialogue-line]').count(), 8);
  assert.ok(await page.locator('.dl-ar').count() === 8);
  await page.click('[data-testid=dialogue-ar]');
  assert.equal(await page.locator('.dl-ar').count(), 0);
  await page.click('[data-testid=dialogue-play]');
  await page.waitForSelector('.dl-line.now');
  await page.click('[data-testid=dialogue-play]');
  await page.click('[data-testid=tab-quiz]');
  const tq = trackQuiz(TRACKS.find((t) => t.id === 'tech'));
  assert.match(await answerQuiz(page, tq), /100%/);
  log('tech track: save 1 word then all 12 to the notebook (saved in DB, source=career), 8 terms, dialogue plays line by line + hide Arabic, quiz 100%');

  // ---- unit: meetings quiz fail → pass ----
  await page.goto(`${BASE}/career/units/meetings`);
  await page.waitForSelector('[data-testid=phrase-list]');
  assert.equal(await page.locator('.phrase-item').count(), 6);
  await page.click('[data-testid=tab-quiz]');
  const mq = unitQuiz(UNITS.find((u) => u.id === 'meetings'));
  assert.match(await answerQuiz(page, mq, 2), /تحتاج 70%/);
  await page.click('[data-testid=cq-retry]');
  assert.match(await answerQuiz(page, mq), /أكملت هذه الوحدة/);
  await page.reload();
  await page.waitForSelector('[data-testid=unit-completed]');
  log('meetings unit: 6 key phrases, quiz with mistakes → not passed, retry → completed (saved, survives reload)');

  // ---- unit: phone → AI voice role-play ----
  await page.goto(`${BASE}/career/units/phone`);
  await page.click('[data-testid=tab-roleplay]');
  await page.click('[data-testid=start-roleplay]');
  await page.waitForURL(/\/tutor\/\d+$/);
  await page.waitForSelector('text=Blue Bank');
  assert.equal(db.prepare('SELECT scenario FROM tutor_sessions WHERE user_id = ? ORDER BY id DESC').get(uid).scenario, 'pro-phone');
  log('phone unit → voice role-play opens the AI tutor in the "work phone call" scenario');
  await page.goto(`${BASE}/tutor`);
  await page.waitForSelector('[data-testid=scenarios-work]');
  assert.equal(await page.locator('[data-testid=scenarios-work] .scenario-card').count(), 7);
  assert.equal(await page.locator('[data-testid=scenarios-daily] .scenario-card').count(), 10);
  log('tutor page: 10 daily scenarios + 7 work scenarios');

  // ---- unit: emails → writing checked by rules + Claude ----
  await page.goto(`${BASE}/career/units/emails`);
  await page.click('[data-testid=tab-dialogue]');
  assert.equal(await page.locator('[data-testid=dialogue-line]').count(), 6);
  await page.click('[data-testid=tab-writing]');
  await page.fill('[data-testid=email-text]', 'Dear Mr. Lee,\nI am writing to ask for a day off on Thursday. i have a doctor appointment.\nThank you for your help.\nBest regards,\nAhmed');
  await page.click('[data-testid=email-send]');
  await page.waitForSelector('[data-testid=writing-result]');
  assert.match(await page.innerText('[data-testid=check-greeting]'), /✓/);
  assert.match(await page.innerText('[data-testid=check-keywords]'), /✓/);
  assert.match(await page.innerText('[data-testid=check-capitals]'), /✗/);
  assert.match(await page.innerText('[data-testid=ai-feedback]'), /I have/);
  assert.ok(claudeCalls.some((c) => JSON.stringify(c.messages).includes('i have a doctor appointment')));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM career_writing WHERE user_id = ?').get(uid).n, 1);
  await page.screenshot({ path: path.join(shots, '123-email-feedback.png'), fullPage: true });
  log('emails unit: model email + writing task → rule checks (✓ greeting/keywords, ✗ lowercase "i") + Claude correction, saved');

  // ---- notebook has the work words ----
  await page.goto(`${BASE}/words/notebook?topic=work`);
  await page.waitForSelector('.nb-list, [data-testid=nb-word], .word-row');
  assert.match(await page.innerText('body'), /bug/);
  log('words notebook: the "English for work" topic holds the saved specialised words');

  // ---- smart coach reacts to forgetting ----
  const ins = db.prepare('INSERT INTO review_log (user_id, word_id, study_date, correct, kind) VALUES (?, ?, date(\'now\', \'localtime\'), ?, ?)');
  for (let i = 0; i < 12; i++) ins.run(uid, 'bug', i % 3 ? 0 : 1, 'review');
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=coach]');
  assert.match(await page.innerText('[data-testid=coach-memory]'), /يحتاج تدريباً/);
  assert.equal(await page.locator('.cp-item').first().getAttribute('data-testid'), 'plan-review');
  assert.match(await page.innerText('[data-testid=coach]'), /5 كلمات جديدة فقط/);
  await page.goto(`${BASE}/words`);
  await page.waitForSelector('[data-testid=coach-cap]');
  log('coach: many wrong reviews → memory marked weak, review moved to the top of the plan, new words limited to 5 (also shown on the words page)');

  // ================= mobile (same account = sync) =================
  const mctx = await browser.newContext({ ...devices['iPhone 13'] });
  const m = await mctx.newPage();
  watch(m);
  await m.goto(`${BASE}/login`);
  await m.fill('input[type=email]', 'career@test.com');
  await m.fill('input[type=password]', 'password123');
  await m.click('[data-testid=auth-submit]');
  await m.waitForSelector('[data-testid=coach]');
  await noOverflow(m, 'mobile dashboard');
  await m.screenshot({ path: path.join(shots, '124-mobile-dashboard-coach.png'), fullPage: true });
  await m.click('.bottomnav >> text=العمل');
  await m.waitForSelector('[data-testid=career-current]');
  assert.match(await m.innerText('[data-testid=career-current-title]'), /التقنية/);
  assert.match(await m.innerText('[data-testid=unit-meetings]'), /مكتملة/);
  await noOverflow(m, 'mobile career');
  await m.screenshot({ path: path.join(shots, '125-mobile-career.png'), fullPage: true });
  for (const u of ['/career/tracks/tech', '/career/units/customers', '/career/units/emails', '/tutor', '/profile']) {
    await m.goto(BASE + u);
    await m.waitForLoadState('networkidle');
    await noOverflow(m, `mobile ${u}`);
  }
  await m.goto(`${BASE}/career/units/emails`);
  await m.click('[data-testid=tab-writing]');
  await m.waitForSelector('.prev-email', { state: 'attached' });
  await m.screenshot({ path: path.join(shots, '126-mobile-email.png'), fullPage: true });
  log('mobile (iPhone 13), same account: field, completed unit and saved email appear (data synced through the server); no horizontal overflow on 7 pages');

  // ---- password change on the phone logs the laptop out ----
  await m.goto(`${BASE}/profile`);
  await m.fill('[data-testid=password-form] input[autocomplete=current-password]', 'password123');
  await m.fill('[data-testid=password-form] input[autocomplete=new-password]', 'newpassword123');
  await m.click('[data-testid=password-save]');
  await m.waitForSelector('[data-testid=security-msg]');
  assert.match(await m.innerText('[data-testid=security-msg]'), /تم تغيير كلمة المرور/);
  await page.goto(`${BASE}/career`);
  await page.waitForURL(/\/login$/);
  await m.goto(`${BASE}/career`);
  await m.waitForSelector('[data-testid=career-current]');
  log('password changed on the phone → the laptop session ends and goes to login; the phone stays logged in');

  // ---- desktop layout: nav fits ----
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.fill('input[type=email]', 'career@test.com');
  await page.fill('input[type=password]', 'newpassword123');
  await page.click('[data-testid=auth-submit]');
  await page.waitForURL(/\/career$/); // back to the page that asked for the login
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=coach]');
  await noOverflow(page, 'desktop 1024 dashboard');
  const navOk = await page.evaluate(() => { const n = document.querySelector('.topnav'); return n.scrollWidth <= n.clientWidth + 1; });
  assert.ok(navOk, 'top navigation fits at 1024px');
  log('desktop 1024px: navigation with 7 sections fits, no overflow');

  assert.deepEqual(errors, []);
  log('no console or page errors');
  console.log('\nCareer + smart coach E2E passed ✔');
} finally {
  await browser.close();
  server.kill();
  anthropic.close();
}
