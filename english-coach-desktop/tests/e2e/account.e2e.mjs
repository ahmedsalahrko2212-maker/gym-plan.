// E2E for phase 1: sign up / log in, placement test (auto-saved, resumable after closing the program), result,
// home with level, stage, plan and path, profile auto-save, remember-me, several accounts, password, delete.
// Run `npm run build` first; on Linux use a virtual display: xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:account
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-acc-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

// the answer key, straight from the app's own question bank
const tmpData = path.join(userData, 'placement.cjs');
buildSync({ entryPoints: [path.join(root, 'src/main/data/placement.ts')], outfile: tmpData, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { QUESTIONS } = require(tmpData);

async function launch() {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  win.on('dialog', (d) => d.accept());
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
const db = () => new DatabaseSync(path.join(userData, 'english-coach.db'), { readOnly: true });
async function register(win, name, email, password, remember = true) {
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', name);
  await win.fill('[data-testid=email]', email);
  await win.fill('[data-testid=password]', password);
  if (!remember) await win.uncheck('[data-testid=remember]');
  await win.click('[data-testid=auth-submit]');
}
async function login(win, email, password, remember = true) {
  await win.click('[data-testid=tab-login]');
  await win.fill('[data-testid=email]', email);
  await win.fill('[data-testid=password]', password);
  if (!remember) await win.uncheck('[data-testid=remember]'); else await win.check('[data-testid=remember]');
  await win.click('[data-testid=auth-submit]');
}
/** Plan: tiers 0 and 1 right, everything harder "I don't know" → level A2 (elementary). */
const answerFor = (q) => (q.tier <= 1 ? q.answer : -1);
async function answerCurrent(win, viaKeyboard) {
  const qid = await win.getAttribute('[data-testid=question]', 'data-qid');
  const q = QUESTIONS.find((x) => x.id === qid);
  const a = answerFor(q);
  if (viaKeyboard) await win.keyboard.press(a === -1 ? '0' : String(a + 1));
  else await (a === -1 ? win.click('[data-testid=dont-know]') : win.locator('[data-testid=option]').nth(a).click());
  return q;
}

let { app, win } = await launch();
try {
  // ---- sign-in screen ----
  assert.equal(await win.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await win.locator('.sidebar').count(), 0, 'nothing of the program is shown before signing in');
  await win.screenshot({ path: path.join(shots, '10-login-ar.png') });
  await register(win, 'A', 'bad', 'short');
  assert.match(await win.innerText('[data-testid=auth-error]'), /الاسم يجب/);
  await register(win, 'Ahmed Salah', 'bad', 'short');
  assert.match(await win.innerText('[data-testid=auth-error]'), /البريد الإلكتروني غير صحيح/);
  await register(win, 'Ahmed Salah', 'ahmed@test.com', 'short');
  assert.match(await win.innerText('[data-testid=auth-error]'), /8 أحرف/);
  await register(win, 'Ahmed Salah', 'Ahmed@Test.com', 'password123', false);
  await win.waitForSelector('[data-testid=no-placement]');
  assert.match(await win.innerText('h1'), /أهلاً Ahmed/);
  assert.match(await win.innerText('[data-testid=user-chip]'), /Ahmed Salah/);
  log('sign-in screen (RTL): name/email/password validated in Arabic; account created → home asks for the placement test');

  // ---- placement: answer 5, exit, close the program ----
  await win.click('[data-testid=go-placement]');
  await win.click('[data-testid=start-test]');
  for (let i = 0; i < 5; i++) {
    await answerCurrent(win, i % 2 === 0);
    if (i % 2 === 0) await win.keyboard.press('Enter'); else await win.click('[data-testid=next]');
    await win.waitForFunction((n) => document.querySelector('[data-testid=q-counter]')?.textContent.includes(String(n)), i + 2);
  }
  await win.screenshot({ path: path.join(shots, '11-placement-question.png') });
  await win.click('[data-testid=exit-test]');
  await win.waitForSelector('[data-testid=no-placement]');
  assert.match(await win.innerText('[data-testid=go-placement]'), new RegExp(`6 من ${QUESTIONS.length}`));
  const d = db().prepare('SELECT answers, idx FROM placement_drafts').get();
  assert.equal(Object.keys(JSON.parse(d.answers)).length, 5);
  assert.equal(d.idx, 5);
  log(`placement: 5 answers (keyboard 1–4/0 + Enter, and mouse) saved instantly in the database; home offers "continue (6 of ${QUESTIONS.length})"`);
} finally { await app.close(); }

// ---- reopen: not remembered → login; then resume the test at question 6 ----
({ app, win } = await launch());
try {
  assert.equal(await win.locator('[data-testid=auth-submit]').count(), 1, '"remember me" was off → must sign in');
  await login(win, 'ahmed@test.com', 'wrong-password', false);
  assert.match(await win.innerText('[data-testid=auth-error]'), /البريد أو كلمة المرور غير صحيحة/);
  await login(win, 'AHMED@test.com', 'password123', true);
  await win.waitForSelector('[data-testid=no-placement]');
  await win.click('[data-testid=go-placement]');
  await win.click('[data-testid=resume-test]');
  await win.waitForFunction(() => document.querySelector('[data-testid=q-counter]')?.textContent.includes('6'));
  for (let i = 5; i < QUESTIONS.length; i++) {
    await answerCurrent(win, false);
    if (i < QUESTIONS.length - 1) {
      await win.click('[data-testid=next]');
      await win.waitForFunction((n) => document.querySelector('[data-testid=q-counter]')?.textContent.includes(String(n)), i + 2);
    }
  }
  await win.click('[data-testid=finish]');
  await win.waitForSelector('[data-testid=result]');
  assert.match(await win.innerText('[data-testid=result-level]'), /ما قبل المتوسط/);
  assert.match(await win.innerText('[data-testid=result]'), /A2/);
  assert.match(await win.innerText('[data-testid=score-letters]'), /\d\/\d/);
  await win.screenshot({ path: path.join(shots, '12-placement-result.png') });
  const r = db().prepare('SELECT level, score FROM placement_results').get();
  assert.equal(r.level, 'a2');
  assert.equal(db().prepare('SELECT COUNT(*) AS n FROM placement_drafts').get().n, 0);
  log(`reopened the program: wrong password refused; signed in → test resumed at question 6; result A2 (${r.score}/${QUESTIONS.length}) saved, draft cleared`);

  // ---- home ----
  await win.click('[data-testid=go-home]');
  await win.waitForSelector('[data-testid=hero]');
  assert.match(await win.innerText('[data-testid=current-stage]'), /محادثات حقيقية/);
  assert.match(await win.innerText('[data-testid=stat-level]'), /ما قبل المتوسط/);
  assert.equal(await win.locator('.plan-item').count(), 6);
  assert.match(await win.innerText('[data-testid=plan]'), /60 دقيقة/);
  assert.equal(await win.locator('[data-testid=stage-skipped]').count(), 3);
  assert.equal(await win.locator('[data-testid=stage-current]').count(), 1);
  await win.screenshot({ path: path.join(shots, '13-home-ar.png') });
  log('home: level A2, current stage "Real conversations", 3 earlier stages skipped, today\'s plan 60 min in 6 parts (lessons open in phase 2)');

  // ---- profile auto-save → plan follows ----
  await win.click('[data-testid=nav-settings]');
  await win.waitForSelector('[data-testid=account]');
  await win.selectOption('[data-testid=acc-minutes]', '30');
  await win.waitForSelector('[data-testid=account-saved]');
  await win.selectOption('[data-testid=acc-goal]', 'work');
  await win.fill('[data-testid=acc-field]', 'Accounting');
  await win.locator('[data-testid=acc-field]').blur();
  await win.waitForFunction(() => true);
  await win.waitForTimeout(300);
  const p = db().prepare('SELECT goal, daily_minutes, field FROM profiles').get();
  assert.deepEqual({ ...p }, { goal: 'work', daily_minutes: 30, field: 'Accounting' });
  assert.match(await win.innerText('[data-testid=acc-placement]'), /A2/);
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=plan]');
  assert.match(await win.innerText('[data-testid=plan]'), /(30|35) دقيقة/);
  log('settings → my account: daily time 30 min, goal and field auto-saved (no save button); home plan rescaled');
} finally { await app.close(); }

// ---- reopen: remembered → straight in; second account on the same computer ----
({ app, win } = await launch());
try {
  await win.waitForSelector('[data-testid=hero]');
  log('reopened with "remember me": opens directly on the home page');
  await win.click('[data-testid=logout]');
  await win.waitForSelector('[data-testid=auth-submit]');
  await register(win, 'Mona', 'mona@test.com', 'password123');
  await win.waitForSelector('[data-testid=no-placement]');
  assert.match(await win.innerText('[data-testid=user-chip]'), /Mona/);
  log('logout → second account "Mona" on the same computer starts clean (no test, no plan of Ahmed)');

  // password change, then delete Mona
  await win.click('[data-testid=nav-settings]');
  await win.fill('[data-testid=pw-current]', 'wrongpass1');
  await win.fill('[data-testid=pw-next]', 'newpassword1');
  await win.click('[data-testid=pw-save]');
  assert.match(await win.innerText('[data-testid=security-msg]'), /كلمة المرور غير صحيحة/);
  await win.fill('[data-testid=pw-current]', 'password123');
  await win.fill('[data-testid=pw-next]', 'newpassword1');
  await win.click('[data-testid=pw-save]');
  await win.waitForFunction(() => /تم تغيير/.test(document.querySelector('[data-testid=security-msg]')?.textContent || ''));
  await win.fill('[data-testid=del-password]', 'newpassword1');
  await win.click('[data-testid=delete-account]');
  await win.waitForSelector('[data-testid=auth-submit]');
  await login(win, 'mona@test.com', 'newpassword1');
  assert.match(await win.innerText('[data-testid=auth-error]'), /غير صحيحة/);
  const users = db().prepare('SELECT email FROM users').all().map((u) => u.email);
  assert.deepEqual(users, ['ahmed@test.com']);
  log('Mona: wrong current password refused, password changed, account deleted (confirm dialog) → cannot sign in; Ahmed untouched');

  // English UI
  await login(win, 'ahmed@test.com', 'password123');
  await win.waitForSelector('[data-testid=hero]');
  await win.click('[data-testid=lang-toggle]');
  await win.waitForFunction(() => document.documentElement.dir === 'ltr');
  assert.match(await win.innerText('[data-testid=plan]'), /Today’s plan/);
  await win.screenshot({ path: path.join(shots, '14-home-en.png') });
  await win.click('[data-testid=lang-toggle]');
  const o = await win.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(o <= 0);
  assert.deepEqual(errors, []);
  log('English interface (LTR) works; no horizontal scroll; no UI errors');
  console.log('\nPhase 1 (accounts + placement + home) E2E passed ✔');
} finally { await app.close(); }
