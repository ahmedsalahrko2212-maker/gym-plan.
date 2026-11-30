// E2E for weekly / monthly exams, reports, charts, personalised reviews and stage promotion (phase 6).
// Run `npm run build` first. The browser clock is moved to day 7 / 30 / 60 to reach each exam.
// Pronunciation uses Chromium's fake microphone + a local stand-in for Azure (no keys here).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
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

function toneWav() {
  const rate = 16000; const n = 4800; const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 2000), 44 + i * 2);
  return b;
}
// Azure stand-in: every pronunciation attempt scores 85
const azure = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    res.writeHead(200, { 'content-type': req.url.startsWith('/stt') ? 'application/json' : 'audio/wav' });
    res.end(req.url.startsWith('/stt') ? JSON.stringify({ RecognitionStatus: 'Success', DisplayText: 'ok', NBest: [{ Display: 'ok', Lexical: 'ok', AccuracyScore: 86, FluencyScore: 84, CompletenessScore: 100, PronScore: 85, Words: [] }] }) : toneWav());
  });
});
await new Promise((r) => azure.listen(0, r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-exams-'));
const DB_PATH = path.join(tmp, 'e2e.db');
const PORT = 3461;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT), DB_PATH, JWT_SECRET: 'e2e', TTS_CACHE_DIR: path.join(tmp, 'tts'), AZURE_SPEECH_KEY: 'stand-in', AZURE_STT_URL: `http://127.0.0.1:${azure.address().port}/stt`, AZURE_TTS_URL: `http://127.0.0.1:${azure.address().port}/tts` },
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}
const db = new DatabaseSync(DB_PATH);
const examItems = (id) => JSON.parse(db.prepare('SELECT items FROM exams WHERE id = ?').get(id).items);
const reviewItems = (id) => JSON.parse(db.prepare('SELECT items FROM exam_reviews WHERE id = ?').get(id).items);
const at = (days) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0); return d; };

const errors = [];
let step = '';
const log = (s) => { step = s; console.log(`  ✓ ${s}`); };
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};

/** Take the exam on screen. Skills in `wrong` get wrong answers; speaking items are recorded with the mic. */
async function takeExam(page, { wrong = [], resumeCheck = false } = {}) {
  await page.waitForSelector('[data-testid=exam-counter]');
  const id = Number(page.url().split('/').pop());
  const items = examItems(id);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    await page.waitForFunction((n) => Number(document.querySelector('[data-testid=exam-counter]')?.textContent.match(/\d+/)?.[0]) === n, i + 1);
    if (it.kind === 'speak') {
      await page.click('[data-testid=speak-record]');
      await page.waitForTimeout(700);
      await page.click('[data-testid=speak-record]');
      await page.waitForSelector('[data-testid=speak-score]');
    } else {
      const choice = wrong.includes(it.skill) ? (it.answer + 1) % it.options.length : it.answer;
      const sel = it.kind.startsWith('word_') ? '[data-testid=wq-option]' : '[data-testid=exam-option]';
      await page.locator(sel).nth(choice).click();
      await page.waitForFunction(([s, c]) => document.querySelectorAll(s)[c]?.classList.contains('selected'), [sel, choice]);
    }
    if (resumeCheck && i === 4) {
      await page.waitForTimeout(300);
      await page.reload();
      await page.waitForFunction(() => Number(document.querySelector('[data-testid=exam-counter]')?.textContent.match(/\d+/)?.[0]) === 6);
      log('closing mid-exam and coming back resumes at question 6 (answers saved)');
      continue; // already on the next question
    }
    if (i < items.length - 1) await page.click('[data-testid=exam-next]');
  }
  await page.click('[data-testid=exam-submit]');
  await page.waitForSelector('[data-testid=exam-report]', { timeout: 20_000 });
  return id;
}

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['microphone'] });
  await ctx.clock.setFixedTime(at(0));
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${BASE}/login`);
  assert.equal((await page.request.post(`${BASE}/api/auth/register`, { data: { name: 'Ahmed', email: 'exams@test.com', password: 'password123' } })).status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } });

  // ---- day 0 ----
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=exam-strip]');
  assert.match(await page.innerText('[data-testid=exam-strip-weekly]'), /بعد 7 يوم/);
  await page.click('[data-testid=dash-exams]');
  await page.waitForSelector('[data-testid=card-weekly]');
  assert.match(await page.innerText('[data-testid=status-weekly]'), /بعد 7 يوم/);
  assert.match(await page.innerText('[data-testid=status-monthly]'), /بعد 30 يوم/);
  assert.equal(await page.locator('[data-testid=start-weekly]').count(), 0);
  assert.match(await page.innerText('[data-testid=stage-title]'), /الأساسيات/);
  log('day 0: weekly opens in 7 days, monthly in 30; current stage shown with the rule to move on');

  // ---- day 7: weekly exam, fail listening ----
  await ctx.clock.setFixedTime(at(7));
  await page.reload();
  await page.click('[data-testid=start-weekly]');
  await page.waitForSelector('[data-testid=exam-counter]');
  assert.equal(await page.locator('.exam-sec').count(), 6);
  await page.screenshot({ path: path.join(shots, '100-exam-question.png'), fullPage: true });
  const w1 = await takeExam(page, { wrong: ['listening'], resumeCheck: true });
  assert.match(await page.innerText('[data-testid=report-result]'), /لم تنجح/);
  assert.match(await page.innerText('[data-testid=bar-listening]'), /0%/);
  assert.match(await page.innerText('[data-testid=bar-pronunciation]'), /85%/);
  assert.match(await page.innerText('[data-testid=weaknesses]'), /الاستماع/);
  assert.match(await page.innerText('[data-testid=recommendations]'), /الاستماع/);
  assert.ok(await page.locator('[data-testid=redo-link]').count() >= 1);
  assert.equal(await page.locator('[data-testid=report-reviews] .history-row').count(), 1);
  await page.screenshot({ path: path.join(shots, '101-weekly-report-failed.png'), fullPage: true });
  log(`weekly exam #${w1}: 27 questions in 6 skills (pronunciation recorded with the mic → 85), listening 0% → not passed, recommendations + lessons to redo + 1 personal review`);

  // ---- personalised review → retake ----
  await page.goto(`${BASE}/exams`);
  assert.match(await page.innerText('[data-testid=status-weekly]'), /المراجعات المخصصة/);
  await page.click('[data-testid=review-link]');
  await page.waitForSelector('[data-testid=review-counter]');
  const rid = Number(page.url().split('/').pop());
  const ritems = reviewItems(rid);
  for (let i = 0; i < ritems.length; i++) {
    const it = ritems[i];
    const sel = it.kind.startsWith('word_') ? '[data-testid=wq-option]' : '[data-testid=exam-option]';
    await page.locator(sel).nth(it.answer).click();
    await page.waitForSelector('[data-testid=review-feedback].alert-success');
    if (i === 0) await page.screenshot({ path: path.join(shots, '102-personal-review.png'), fullPage: true });
    if (i < ritems.length - 1) await page.click('[data-testid=review-next]');
  }
  await page.click('[data-testid=review-finish]');
  await page.waitForSelector('[data-testid=review-result]');
  assert.match(await page.innerText('[data-testid=review-result]'), /100%/);
  log(`listening review: ${ritems.length} questions with instant feedback → done (100%)`);

  await page.goto(`${BASE}/exams`);
  assert.match(await page.innerText('[data-testid=status-weekly]'), /إعادة الامتحان/);
  await page.click('[data-testid=start-weekly]');
  await takeExam(page);
  assert.match(await page.innerText('[data-testid=report-result]'), /ناجح/);
  log('retake after the review: passed');

  // ---- progress charts & history ----
  await page.goto(`${BASE}/exams`);
  await page.waitForSelector('[data-testid=progress] .viz-svg');
  assert.match(await page.innerText('[data-testid=pass-rate]'), /50%/);
  assert.equal(await page.locator('[data-testid=progress] .viz-svg').first().locator('.viz-mark.ringed').count(), 2);
  assert.equal(await page.locator('.multiple').count(), 6);
  assert.equal(await page.locator('[data-testid=history-item]').count(), 2);
  const chart = page.locator('[data-testid=progress] .viz-svg').first();
  const box = await chart.boundingBox();
  await chart.hover({ position: { x: box.width - 20, y: box.height / 2 } });
  await page.waitForSelector('.viz-tip');
  assert.match(await page.innerText('.viz-tip'), /\d+%/);
  await page.screenshot({ path: path.join(shots, '103-progress-charts.png'), fullPage: true });
  await page.click('[data-testid=toggle-table]');
  assert.equal(await page.locator('[data-testid=progress] .viz-table tbody tr').count(), 2);
  await page.click('[data-testid=toggle-table]');
  log('progress: pass rate 50%, overall line chart with hover tooltip, 6 skill small multiples, table view, history');

  // ---- day 30: monthly, all correct → promoted ----
  await ctx.clock.setFixedTime(at(30));
  await page.reload();
  await page.click('[data-testid=start-monthly]');
  await takeExam(page);
  await page.waitForSelector('[data-testid=promotion]');
  assert.match(await page.innerText('[data-testid=promotion]'), /إنجليزي النجاة اليومي/);
  assert.match(await page.innerText('[data-testid=comparison]'), /أول امتحان شهري/);
  await page.waitForSelector('[data-testid=development]');
  await page.screenshot({ path: path.join(shots, '104-monthly-promoted.png'), fullPage: true });
  await page.goto(`${BASE}/exams`);
  assert.match(await page.innerText('[data-testid=stage-title]'), /إنجليزي النجاة اليومي/);
  log('monthly exam (43 questions) passed → moved to the next stage ("Survival English")');

  // ---- day 60: monthly, weaker → comparison, not promoted ----
  await ctx.clock.setFixedTime(at(60));
  await page.reload();
  await page.click('[data-testid=start-monthly]');
  await takeExam(page, { wrong: ['conversation'] });
  await page.waitForSelector('[data-testid=cmp-conversation]');
  assert.match(await page.innerText('[data-testid=cmp-conversation]'), /-100/);
  assert.match(await page.innerText('[data-testid=cmp-vocabulary]'), /—|0/);
  assert.match(await page.innerText('[data-testid=not-ready]'), /المحادثة/);
  assert.match(await page.innerText('[data-testid=development]'), /الاستماع/);
  await page.screenshot({ path: path.join(shots, '105-monthly-comparison.png'), fullPage: true });
  await page.goto(`${BASE}/exams`);
  assert.match(await page.innerText('[data-testid=stage-title]'), /إنجليزي النجاة اليومي/, 'stays on the same stage');
  log('second monthly: compared with last month (conversation −100), not ready → stays on the stage, review created');

  await page.click('[data-testid=lang-toggle]');
  await page.waitForSelector('text=Exams & progress');
  await page.click('[data-testid=lang-toggle]');
  log('English interface works on the exam pages');
  await ctx.close();

  // ---- mobile ----
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const mctx = await browser.newContext({ ...devices[device] });
    await mctx.clock.setFixedTime(at(60));
    const m = await mctx.newPage();
    m.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
    await m.goto(`${BASE}/login`);
    await m.fill('input[name=email]', 'exams@test.com');
    await m.fill('input[name=password]', 'password123');
    await m.click('[data-testid=auth-submit]');
    await m.waitForSelector('[data-testid=exam-strip]');
    await m.locator('.bottomnav-link[href="/exams"]').tap();
    await m.waitForSelector('[data-testid=progress] .viz-svg');
    await noOverflow(m, 'exams page');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '110-mobile-exams.png'), fullPage: true });
    await m.locator('[data-testid=history-item] a').first().tap();
    await m.waitForSelector('[data-testid=exam-report]');
    await noOverflow(m, 'report');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '111-mobile-report.png'), fullPage: true });
    log(`${device}: exams hub + charts + report fit the screen`);
    await mctx.close();
  }

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log('\nExams E2E: all checks passed');
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  azure.close();
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
