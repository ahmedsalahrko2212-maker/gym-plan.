// E2E for the 60-minute daily lesson (phase 2). Run `npm run build` first.
// The server runs with LESSON_TIME_SCALE so the 60-minute lesson takes ~15 seconds.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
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

const SCALE = 0.004; // 10 min → 2.4 s
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-daily-'));
const PORT = 3457;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(tmp, 'e2e.db'), JWT_SECRET: 'e2e', LESSON_TIME_SCALE: String(SCALE) },
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

const errors = [];
let step = '';
const log = (s) => { step = s; console.log(`  ✓ ${s}`); };
const LONG = { timeout: 30_000 };

async function newUser(ctx, name, email) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${BASE}/login`);
  const r = await page.request.post(`${BASE}/api/auth/register`, { data: { name, email, password: 'password123' } });
  assert.equal(r.status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } }); // absolute beginner
  return page;
}

const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};

async function startCurrent(page) {
  await page.click('[data-testid=overlay-start]');
  await page.waitForSelector('[data-testid=activity-overlay]', { state: 'detached' });
}
async function waitDoneAndNext(page, last = false) {
  await page.waitForSelector('[data-testid=activity-done]', LONG);
  if (!last) await page.click('[data-testid=next-activity]');
}

const browser = await chromium.launch();
try {
  // ======================= Desktop: full lesson =======================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await newUser(ctx, 'Ahmed', 'daily@test.com');

  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=today-box]');
  assert.match(await page.innerText('[data-testid=today-box]'), /اليوم 1 من 7/);
  await page.click('[data-testid=start-lesson]');
  await page.waitForURL('**/lesson/1');
  await page.waitForSelector('[data-testid=activity-overlay]');
  assert.equal(await page.innerText('[data-testid=day-percent]'), '0%');
  assert.equal(await page.innerText('[data-testid=day-remaining]'), '00:15'); // 60 min × scale
  // Later activities are locked
  assert.ok(await page.locator('[data-testid=step-vocabulary]').isDisabled());
  await page.screenshot({ path: path.join(shots, '20-lesson-start.png'), fullPage: true });
  log('dashboard → "start today\'s lesson" opens day 1; content locked until the timer starts');

  // ---------- 1. Listening: start, pause, reload (resume from saved), finish ----------
  await page.click('[data-testid=timer-start]');
  await page.waitForSelector('[data-testid=timer-pause]');
  await page.waitForTimeout(800);
  await page.click('[data-testid=timer-pause]');
  await page.waitForSelector('[data-testid=activity-overlay]');
  const pausedAt = await page.innerText('[data-testid=timer-remaining]');
  await page.waitForTimeout(1200);
  assert.equal(await page.innerText('[data-testid=timer-remaining]'), pausedAt, 'timer must not move while paused');
  log(`start → pause works; paused timer stays at ${pausedAt}`);

  // answer one question, then "close the app" (reload)
  await page.click('[data-testid=timer-resume]');
  await page.locator('[data-testid=listening-question]').nth(0).locator('[data-testid=choice]').nth(0).click();
  await page.reload();
  await page.waitForSelector('[data-testid=resumed]');
  assert.equal(await page.locator('[data-testid=listening-question]').nth(0).locator('.option.selected').count(), 1, 'answer kept after reload');
  log('after reload: progress restored (resume message, saved answer, saved timer)');

  if (await page.locator('[data-testid=activity-overlay]').count()) await startCurrent(page);
  // Completing early is refused by the server
  const early = await page.request.post(`${BASE}/api/daily/1/complete`, { data: {} });
  assert.equal(early.status(), 409);
  assert.equal((await early.json()).error, 'activities_not_done');
  log('server refuses to mark the lesson complete before all activities are done');

  for (let i = 0; i < 3; i++) await page.locator('[data-testid=listening-question]').nth(i).locator('[data-testid=choice]').nth(0).click();
  await page.click('[data-testid=play-dialogue]');
  await page.click('[data-testid=task-submit]');
  await page.waitForSelector('[data-testid=task-result]');
  await page.screenshot({ path: path.join(shots, '21-listening.png'), fullPage: true });
  await waitDoneAndNext(page);
  const pct1 = Number((await page.innerText('[data-testid=day-percent]')).replace('%', ''));
  assert.ok(pct1 >= 16 && pct1 < 100, `daily % after listening = ${pct1}`);
  log(`listening done → daily progress ${pct1}%`);

  // ---------- 2. Vocabulary ----------
  await startCurrent(page);
  const cards = await page.locator('[data-testid=flip]').count();
  assert.ok(cards >= 8);
  for (let i = 0; i < cards; i++) await page.locator('[data-testid=flip]').nth(i).click();
  await page.waitForSelector('[data-testid=task-result]');
  await page.screenshot({ path: path.join(shots, '22-vocabulary.png'), fullPage: true });
  await waitDoneAndNext(page);
  log(`vocabulary: ${cards} flashcards opened`);

  // ---------- 3. Video & translation ----------
  await startCurrent(page);
  await page.click('[data-testid=task-submit]');
  await page.waitForSelector('text=شاهد المشهد كاملاً أولاً');
  while (await page.locator('[data-testid=scene-next]').isEnabled()) await page.click('[data-testid=scene-next]');
  await page.waitForSelector('[data-testid=watched]');
  for (let i = 0; i < 3; i++) await page.locator('[data-testid=translate-question]').nth(i).locator('[data-testid=choice]').nth(1).click();
  await page.screenshot({ path: path.join(shots, '23-video.png'), fullPage: true });
  await page.click('[data-testid=task-submit]');
  await page.waitForSelector('[data-testid=task-result]');
  await waitDoneAndNext(page);
  log('video: scene watched to the end + translation answered (must watch first)');

  // ---------- 4. Conversation ----------
  await startCurrent(page);
  await page.fill('[data-testid=reply-input]', 'banana');
  await page.click('[data-testid=reply-send]');
  await page.waitForSelector('[data-testid=reply-feedback].alert-warn');
  for (let turn = 0; turn < 10; turn++) {
    if (!(await page.locator('[data-testid=reply-input]').count())) break;
    await page.click('[data-testid=reply-hint]');
    const suggestion = (await page.locator('[data-testid=hint-text] span[dir=ltr]').innerText()).split(' / ')[0];
    await page.fill('[data-testid=reply-input]', suggestion);
    await page.click('[data-testid=reply-send]');
    await page.waitForTimeout(750);
  }
  assert.equal(await page.locator('[data-testid=reply-input]').count(), 0, 'all turns answered');
  assert.ok(await page.locator('.msg.me').count() >= 6);
  const reps = await page.locator('[data-testid=repeat-item]').count();
  for (let i = 0; i < reps; i++) {
    assert.ok(await page.locator('[data-testid=repeat-done]').nth(i).isDisabled(), 'must listen before marking repeated');
    await page.locator('[data-testid=repeat-listen]').nth(i).click();
    await page.locator('[data-testid=repeat-done]').nth(i).click();
  }
  await page.waitForSelector('[data-testid=task-result]');
  await page.screenshot({ path: path.join(shots, '24-conversation.png'), fullPage: true });
  await waitDoneAndNext(page);
  log('conversation: wrong reply rejected, 6 turns answered, 5 sentences repeated');

  // ---------- 5. Review ----------
  await startCurrent(page);
  for (let i = 0; i < 30; i++) {
    await page.locator('[data-testid=review-option]').first().click();
    if (await page.locator('[data-testid=review-next]').count()) await page.click('[data-testid=review-next]');
    else break;
  }
  await page.click('[data-testid=task-submit]');
  await page.waitForSelector('[data-testid=task-result]');
  await waitDoneAndNext(page);
  log('review: all words answered');

  // ---------- 6. Quiz ----------
  await startCurrent(page);
  const qn = await page.locator('[data-testid=quiz-question]').count();
  for (let i = 0; i < qn; i++) await page.locator('[data-testid=quiz-question]').nth(i).locator('[data-testid=quiz-option]').nth(0).click();
  await page.click('[data-testid=task-submit]');
  await page.waitForSelector('[data-testid=task-result]');
  assert.match(await page.innerText('[data-testid=task-result]'), /نتيجتك: \d من 6/);
  await page.screenshot({ path: path.join(shots, '25-quiz.png'), fullPage: true });
  await waitDoneAndNext(page, true);
  log(`quiz graded by server: ${await page.innerText('[data-testid=task-result]')}`);

  // ---------- complete ----------
  await page.waitForSelector('[data-testid=all-done]');
  assert.equal(await page.innerText('[data-testid=day-percent]'), '100%');
  await page.click('[data-testid=complete-lesson]');
  await page.waitForSelector('[data-testid=lesson-complete]');
  await page.screenshot({ path: path.join(shots, '26-lesson-complete.png'), fullPage: true });
  log('all 6 activities done → 100% → lesson recorded as complete');

  await page.click('[data-testid=go-dashboard]');
  await page.waitForSelector('[data-testid=today-box]');
  assert.match(await page.innerText('[data-testid=stat-words]'), /\b8\b/);
  assert.match(await page.innerText('[data-testid=stat-streak]'), /\b1\b/);
  assert.match(await page.innerText('[data-testid=today-box]'), /غداً/);
  await page.screenshot({ path: path.join(shots, '27-dashboard-after.png'), fullPage: true });
  await page.goto(`${BASE}/lesson/2`);
  await page.waitForSelector('[data-testid=day-blocked]');
  await page.goto(`${BASE}/lesson`);
  await page.waitForSelector('[data-testid=day-1]');
  assert.match(await page.innerText('[data-testid=day-1]'), /مكتمل/);
  assert.match(await page.innerText('[data-testid=day-2]'), /يُفتح غداً/);
  await page.screenshot({ path: path.join(shots, '28-course.png'), fullPage: true });
  log('dashboard: 8 words, streak 1; day 2 opens tomorrow; day 1 marked completed');
  await ctx.close();

  // ======================= Mobile =======================
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const mctx = await browser.newContext({ ...devices[device] });
    const m = await newUser(mctx, 'Mona', `m-${device.replace(/\W/g, '')}@test.com`);
    await m.goto(`${BASE}/dashboard`);
    await m.waitForSelector('[data-testid=today-box]');
    await noOverflow(m, 'dashboard');
    await m.click('[data-testid=start-lesson]');
    await m.waitForSelector('[data-testid=activity-overlay]');
    await noOverflow(m, 'lesson start');
    await m.click('[data-testid=overlay-start]');
    await m.waitForSelector('[data-testid=timer-pause]');
    await m.waitForTimeout(600);
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '30-mobile-lesson-running.png'), fullPage: true });
    // finish listening on the phone
    for (let i = 0; i < 3; i++) await m.locator('[data-testid=listening-question]').nth(i).locator('[data-testid=choice]').nth(0).tap();
    await m.locator('[data-testid=task-submit]').tap();
    await waitDoneAndNext(m);
    await m.locator('[data-testid=overlay-start]').tap();
    await m.waitForSelector('[data-testid=timer-pause]');
    await noOverflow(m, 'vocabulary');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '31-mobile-vocabulary.png') });
    // pause, leave, come back → still paused at same place
    await m.locator('[data-testid=timer-pause]').tap();
    await m.goto(`${BASE}/lesson`);
    await m.waitForSelector('[data-testid=day-1]');
    await noOverflow(m, 'course list');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '32-mobile-course.png'), fullPage: true });
    await m.click('[data-testid=open-day-1]');
    await m.waitForSelector('[data-testid=resumed]');
    assert.ok(await m.locator('[data-testid=step-vocabulary].selected').count(), 'resumes on the vocabulary activity');
    assert.ok(await m.locator('[data-testid=step-listening].done').count(), 'listening still done');
    log(`${device}: lesson usable, no horizontal scroll, pause → leave → resume works`);
    await mctx.close();
  }

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log('\nDaily lesson E2E: all checks passed');
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
