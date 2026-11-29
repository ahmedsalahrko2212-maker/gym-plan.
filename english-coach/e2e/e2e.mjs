// End-to-end test: builds nothing — run `npm run build` first.
// Starts the real server on a throwaway database and drives it with Playwright (desktop + mobile).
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-e2e-'));
const PORT = 3456;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(tmp, 'e2e.db'), JWT_SECRET: 'e2e' }, stdio: 'inherit',
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

const email = `learner${Date.now()}@test.com`;
const password = 'mypassword1';
const errors = [];
let step = '';
const log = (s) => { step = s; console.log(`  ✓ ${s}`); };

const browser = await chromium.launch();
try {
  // ================= Desktop =================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[019]/.test(m.text())) errors.push(`console: ${m.text()}`); });

  await page.goto(BASE);
  await page.waitForURL('**/login');
  assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await page.getAttribute('html', 'lang'), 'ar');
  await page.screenshot({ path: path.join(shots, '01-login-ar.png') });
  log('unauthenticated user is sent to /login, Arabic RTL by default');

  await page.click('[data-testid=tab-register]');
  await page.fill('input[name=name]', 'Ahmed');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', '123');
  await page.click('[data-testid=auth-submit]');
  await page.waitForSelector('[data-testid=auth-error]');
  log('register rejects a short password');
  await page.fill('input[name=password]', password);
  await page.click('[data-testid=auth-submit]');
  await page.waitForURL('**/placement');
  log('registration logs in and opens the placement test');

  await page.click('[data-testid=start-test]');
  const total = await page.locator('[data-testid=q-counter]').innerText();
  let count = 0;
  for (;;) {
    await page.waitForSelector('[data-testid=question]');
    const qid = await page.getAttribute('[data-testid=question]', 'data-qid');
    if (qid === 'l3') await page.screenshot({ path: path.join(shots, '03-placement-listening.png') });
    // Absolute beginner: knows the capital G and the apple, nothing else.
    if (qid === 'l1' || qid === 'w1') await page.locator('[data-testid=option]').nth(1).click();
    else await page.click('[data-testid=dont-know]');
    count++;
    if (await page.locator('[data-testid=finish]').count()) {
      await page.click('[data-testid=finish]');
      break;
    }
    if (count === 4) {
      await page.reload();
      await page.click('[data-testid=start-test]');
      // Back on question 4 with the chosen answer still selected.
      assert.match(await page.locator('[data-testid=q-counter]').innerText(), / 4 /);
      assert.equal(await page.locator('[data-testid=dont-know].selected').count(), 1);
      log('placement progress survives a page reload');
    }
    if (count === 2) await page.screenshot({ path: path.join(shots, '02-placement-question.png') });
    await page.click('[data-testid=next]');
  }
  await page.waitForSelector('[data-testid=result]');
  assert.equal(await page.innerText('[data-testid=result-level]'), 'مبتدئ تماماً');
  await page.screenshot({ path: path.join(shots, '04-placement-result.png'), fullPage: true });
  log(`placement finished (${total}) → level "مبتدئ تماماً" (Pre-A1)`);

  await page.click('[data-testid=go-dashboard]');
  await page.waitForSelector('[data-testid=stat-level]');
  const stat = (id) => page.innerText(`[data-testid=stat-${id}]`);
  assert.match(await stat('level'), /مبتدئ تماماً/);
  assert.match(await stat('words'), /\b0\b/);
  assert.match(await stat('progress'), /\n0\u200e?[%٪]/);
  assert.match(await page.innerText('[data-testid=current-stage]'), /الأساسيات/);
  await page.screenshot({ path: path.join(shots, '05-dashboard-ar.png'), fullPage: true });
  log('dashboard shows level, stage, words, streak, progress');

  await page.click('[data-testid=start-lesson]');
  await page.waitForSelector('[data-testid=word-card]');
  assert.equal(await page.locator('[data-testid=word-card]').count(), 5);
  for (let i = 0; i < 3; i++) await page.locator('[data-testid=word-know]').nth(i).click();
  await page.screenshot({ path: path.join(shots, '06-lesson.png'), fullPage: true });
  await page.click('[data-testid=complete-lesson]');
  await page.waitForSelector('[data-testid=lesson-done]');
  log('"start today\'s lesson" opens a lesson; completing it saves progress');

  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=stat-words]');
  assert.match(await stat('words'), /\b3\b/);
  assert.match(await stat('streak'), /\b1\b/);
  assert.doesNotMatch(await stat('progress'), /\n0\u200e?[%٪]\u200e?$/);
  log('after reload: 3 words learned, streak 1, progress > 0 (saved in DB)');

  await page.click('[data-testid=lang-toggle]');
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
  await page.waitForSelector('text=Words learned');
  await page.screenshot({ path: path.join(shots, '07-dashboard-en.png'), fullPage: true });
  await page.reload();
  await page.waitForSelector('text=Words learned');
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
  log('language switch to English (LTR) persists after reload');

  await page.goto(`${BASE}/profile`);
  await page.waitForSelector('[data-testid=profile-form]');
  assert.match(await page.innerText('[data-testid=profile-placement]'), /Pre-A1/);
  assert.equal(await page.inputValue('input[name=dailyMinutes]'), '60');
  await page.fill('input[name=field]', 'Software');
  await page.selectOption('select[name=uiLanguage]', 'ar');
  await page.click('[data-testid=profile-save]');
  await page.waitForSelector('[data-testid=profile-msg]');
  assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
  await page.reload();
  await page.waitForSelector('[data-testid=profile-form]');
  assert.equal(await page.inputValue('input[name=field]'), 'Software');
  await page.screenshot({ path: path.join(shots, '08-profile.png'), fullPage: true });
  log('profile edits are saved (field, interface language)');

  await page.click('[data-testid=logout]');
  await page.waitForURL('**/login');
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL('**/login');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'wrong-password');
  await page.click('[data-testid=auth-submit]');
  await page.waitForSelector('[data-testid=auth-error]');
  await page.fill('input[name=password]', password);
  await page.click('[data-testid=auth-submit]');
  await page.waitForURL('**/dashboard');
  log('logout, wrong-password error, and login again all work');
  await ctx.close();

  // ================= Mobile =================
  const mctx = await browser.newContext({ ...devices['iPhone 13'] });
  const m = await mctx.newPage();
  m.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
  await m.goto(`${BASE}/login`);
  await m.screenshot({ path: path.join(shots, '09-mobile-login.png') });
  await m.fill('input[name=email]', email);
  await m.fill('input[name=password]', password);
  await m.click('[data-testid=auth-submit]');
  await m.waitForSelector('[data-testid=stat-words]');
  assert.ok(await m.locator('.bottomnav').isVisible(), 'bottom nav visible on mobile');
  assert.ok(!(await m.locator('.topnav').isVisible()), 'top nav hidden on mobile');
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `no horizontal scroll (overflow ${overflow}px)`);
  await m.screenshot({ path: path.join(shots, '10-mobile-dashboard.png'), fullPage: true });
  await m.click('.bottomnav >> text=اختبار المستوى');
  await m.waitForSelector('[data-testid=previous-result]');
  await m.click('[data-testid=start-test]');
  await m.waitForSelector('[data-testid=question]');
  await m.screenshot({ path: path.join(shots, '11-mobile-question.png') });
  log('mobile layout: bottom navigation, no horizontal scroll, test usable');
  await mctx.close();

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log('\nE2E: all checks passed');
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
