// E2E for the vocabulary system (phase 3). Run `npm run build` first.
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
const { makeQuestion } = await import(path.join(root, 'server/src/vocab.js'));
const { WORD_BY_ID } = await import(path.join(root, 'server/src/data/wordBank.js'));
const shots = path.join(root, 'e2e', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-words-'));
const PORT = 3458;
const BASE = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.js'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(tmp, 'e2e.db'), JWT_SECRET: 'e2e' },
});
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

const errors = [];
let step = '';
const log = (s) => { step = s; console.log(`  ✓ ${s}`); };
const DAY1 = new Date('2026-12-01T10:00:00');
const DAY2 = new Date('2026-12-02T10:00:00');

/** The test knows the bank, so it can work out the right option from the question id. */
async function correctIdx(page) {
  const qid = await page.getAttribute('[data-testid=word-question]', 'data-qid');
  const [wordId, type, ...seed] = qid.split('~');
  return { wordId, idx: makeQuestion(WORD_BY_ID.get(wordId), type, seed.join('~')).answer };
}

async function newUser(ctx, name, email) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${BASE}/login`);
  assert.equal((await page.request.post(`${BASE}/api/auth/register`, { data: { name, email, password: 'password123' } })).status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } });
  return page;
}
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};
const stat = async (page, id) => Number((await page.innerText(`[data-testid=ws-${id}] .stat-value`)).replace(/\D/g, ''));

const browser = await chromium.launch();
try {
  // ======================= Desktop =======================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.clock.setFixedTime(DAY1);
  const page = await newUser(ctx, 'Ahmed', 'words@test.com');

  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=words-strip]');
  await page.click('[data-testid=dash-learn-words]');
  await page.waitForURL('**/words/learn');
  await page.waitForSelector('[data-testid=word-full]');

  // ---- Word card content ----
  assert.equal(await page.innerText('[data-testid=wf-word]'), 'hello');
  assert.equal(await page.innerText('[data-testid=wf-ipa]'), '/həˈloʊ/');
  assert.equal(await page.innerText('[data-testid=wf-meaning]'), 'مرحباً');
  assert.match(await page.innerText('[data-testid=word-full]'), /Hello! My name is Sara\./);
  assert.match(await page.innerText('[data-testid=word-full]'), /مرحباً! اسمي سارة\./);
  assert.match(await page.innerText('[data-testid=wf-situation]'), /متى تستخدمها/);
  await page.click('[data-testid=wf-listen]');
  await page.screenshot({ path: path.join(shots, '40-word-card.png'), fullPage: true });
  log('word card: English, IPA, Arabic-letter pronunciation, audio, meaning, example + translation, usage situation');

  // ---- Go through the cards; quiz is locked until every card is seen ----
  const total = Number((await page.innerText('[data-testid=card-of]')).match(/من (\d+)/)[1]);
  assert.equal(total, 6, 'default 6 words per day');
  for (let i = 1; i < total; i++) await page.click('[data-testid=card-next]');
  await page.click('[data-testid=start-quiz]');
  await page.waitForSelector('[data-testid=word-question]');
  log(`learned ${total} cards, then the set quiz opened`);

  // ---- Quiz: answer right, except every question about "hi" ----
  let qCount = 0;
  for (;;) {
    const { wordId, idx } = await correctIdx(page);
    const pick = wordId === 'hi' ? (idx + 1) % 4 : idx;
    await page.locator('[data-testid=wq-option]').nth(pick).click();
    qCount++;
    if (qCount === 3) await page.screenshot({ path: path.join(shots, '41-set-quiz.png'), fullPage: true });
    if (await page.locator('[data-testid=quiz-submit]').count()) { await page.click('[data-testid=quiz-submit]'); break; }
    await page.click('[data-testid=quiz-next]');
  }
  await page.waitForSelector('[data-testid=set-result]');
  assert.equal(qCount, 12);
  assert.match(await page.innerText('[data-testid=set-score]'), /10 من 12/);
  assert.equal(await page.locator('[data-testid=result-word].bad').count(), 1);
  await page.screenshot({ path: path.join(shots, '42-set-result.png'), fullPage: true });
  log('set quiz (12 questions: meaning / listening / reverse / gap) graded by server: 10/12, "hi" missed');

  await page.goto(`${BASE}/words/learn`);
  await page.waitForSelector('[data-testid=set-result]');
  log('one set per day: reopening shows today\'s result instead of new words');

  // ---- Words home ----
  await page.goto(`${BASE}/words`);
  await page.waitForSelector('[data-testid=ws-learned]');
  assert.equal(await stat(page, 'learned'), 6);
  assert.equal(await stat(page, 'due'), 1);
  assert.equal(await stat(page, 'forgotten'), 1);
  await page.screenshot({ path: path.join(shots, '43-words-home.png'), fullPage: true });
  log('words home: 6 learned, 1 due today, 1 forgotten (the missed word)');

  // ---- Review: wrong → comes back in the same session → right ----
  await page.click('[data-testid=start-review]');
  await page.waitForSelector('[data-testid=word-question]');
  assert.match(await page.innerText('[data-testid=review-progress]'), /1 \/ 1/);
  let { idx } = await correctIdx(page);
  await page.locator('[data-testid=wq-option]').nth((idx + 1) % 4).click();
  await page.waitForSelector('[data-testid=review-feedback].alert-error');
  await page.screenshot({ path: path.join(shots, '44-review-wrong.png'), fullPage: true });
  await page.click('[data-testid=review-next]');
  assert.match(await page.innerText('[data-testid=review-progress]'), /2 \/ 2/, 'wrong word re-queued');
  ({ idx } = await correctIdx(page));
  await page.locator('[data-testid=wq-option]').nth(idx).click();
  await page.waitForSelector('[data-testid=review-feedback].alert-success');
  assert.match(await page.innerText('[data-testid=review-feedback]'), /غداً/);
  await page.click('[data-testid=review-next]');
  await page.waitForSelector('[data-testid=review-done]');
  log('review: wrong answer re-queued in the same session; after a correct answer the next review is tomorrow');

  await page.goto(`${BASE}/words/review`);
  await page.waitForSelector('[data-testid=review-empty]');
  log('nothing else due today');

  // ---- Notebook: search, filters, favorites, detail ----
  await page.goto(`${BASE}/words/notebook`);
  await page.waitForSelector('[data-testid=nb-row]');
  assert.equal(await page.locator('[data-testid=nb-row]').count(), 6);
  await page.fill('[data-testid=nb-search]', 'morn');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 1);
  assert.equal(await page.getAttribute('[data-testid=nb-row]', 'data-word'), 'good morning');
  await page.fill('[data-testid=nb-search]', 'تصبح');
  await page.waitForFunction(() => document.querySelector('[data-testid=nb-row]')?.dataset.word === 'good night');
  await page.fill('[data-testid=nb-search]', 'coffee');
  await page.waitForSelector('[data-testid=nb-upcoming]');
  assert.equal(await page.locator('[data-testid=nb-row]').count(), 0, 'not in the notebook');
  assert.equal(await page.locator('[data-testid=nb-upcoming] .nb-row').count(), 1, 'found among upcoming words');
  log('search works in English and Arabic, and also finds words not learned yet');

  await page.fill('[data-testid=nb-search]', '');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=nb-list] [data-testid=nb-row]').length === 6);
  await page.locator('[data-testid=nb-row][data-word="hello"] [data-testid=star]').click();
  await page.click('[data-testid=tab-favorites]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 1);
  await page.reload();
  await page.waitForSelector('[data-testid=nb-row][data-word="hello"]');
  assert.equal(await page.locator('[data-testid=nb-row]').count(), 1);
  log('favorites: starred "hello", saved in the database (survives reload)');

  await page.click('[data-testid=tab-all]');
  await page.click('[data-testid=topic-chip-verbs]');
  await page.waitForSelector('[data-testid=nb-empty]');
  await page.click('[data-testid=topic-chip-greetings]');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 6);
  log('topic filter: greetings → 6, verbs → 0');

  await page.locator('[data-testid=nb-row][data-word="hi"] [data-testid=nb-open]').click();
  await page.waitForSelector('[data-testid=word-modal]');
  const stats = await page.innerText('[data-testid=word-stats]');
  assert.match(stats, /خطأ\s*2/);
  assert.equal(await page.locator('.hdot.bad').count(), 2);
  await page.screenshot({ path: path.join(shots, '45-notebook-modal.png') });
  await page.click('[data-testid=modal-close]');
  await page.screenshot({ path: path.join(shots, '46-notebook.png'), fullPage: true });
  log('word details: full card + stats (2 mistakes) + attempt history');

  // ---- Settings ----
  await page.goto(`${BASE}/words`);
  await page.selectOption('[data-testid=per-day]', '8');
  await page.reload();
  await page.waitForSelector('[data-testid=per-day]');
  assert.equal(await page.inputValue('[data-testid=per-day]'), '8');
  log('words-per-day setting (5–8) saved');

  // ---- Next day: automatic review of all words + a new set of 8 ----
  await ctx.clock.setFixedTime(DAY2);
  await page.goto(`${BASE}/dashboard`);
  await page.waitForSelector('[data-testid=dash-due]');
  assert.match(await page.innerText('[data-testid=dash-due]'), /6/);
  await page.goto(`${BASE}/words`);
  await page.waitForSelector('[data-testid=ws-due]');
  assert.equal(await stat(page, 'due'), 6);
  await page.click('[data-testid=start-set]');
  await page.waitForSelector('[data-testid=card-of]');
  assert.match(await page.innerText('[data-testid=card-of]'), /من 8/);
  assert.notEqual(await page.innerText('[data-testid=wf-word]'), 'hello');
  log('next day: all 6 words due for automatic review; a new set of 8 words is ready');

  await page.click('[data-testid=lang-toggle]');
  await page.waitForSelector('text=Word 1 of 8');
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
  await page.screenshot({ path: path.join(shots, '47-word-card-en.png'), fullPage: true });
  await page.click('[data-testid=lang-toggle]');
  log('English interface (LTR) works on the word pages');
  await ctx.close();

  // ======================= Mobile =======================
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const mctx = await browser.newContext({ ...devices[device] });
    await mctx.clock.setFixedTime(DAY1);
    const m = await newUser(mctx, 'Mona', `w-${device.replace(/\W/g, '')}@test.com`);
    const tag = device === 'iPhone 13' ? 'iphone' : 'pixel';
    await m.goto(`${BASE}/words`);
    await m.waitForSelector('[data-testid=ws-learned]');
    await noOverflow(m, 'words home');
    if (tag === 'iphone') await m.screenshot({ path: path.join(shots, '50-mobile-words-home.png'), fullPage: true });
    await m.locator('[data-testid=start-set]').tap();
    await m.waitForSelector('[data-testid=word-full]');
    await noOverflow(m, 'word card');
    if (tag === 'iphone') await m.screenshot({ path: path.join(shots, '51-mobile-word-card.png'), fullPage: true });
    for (let i = 1; i < 6; i++) await m.locator('[data-testid=card-next]').tap();
    await m.locator('[data-testid=start-quiz]').tap();
    for (;;) {
      await m.waitForSelector('[data-testid=word-question]');
      const r = await correctIdx(m);
      await m.locator('[data-testid=wq-option]').nth(r.idx).tap();
      if (await m.locator('[data-testid=quiz-submit]').count()) { await m.locator('[data-testid=quiz-submit]').tap(); break; }
      await m.locator('[data-testid=quiz-next]').tap();
    }
    await m.waitForSelector('[data-testid=set-result]');
    assert.match(await m.innerText('[data-testid=set-score]'), /12 من 12/);
    await noOverflow(m, 'set result');
    await m.locator('[data-testid=go-notebook]').tap();
    await m.waitForSelector('[data-testid=nb-row]');
    await noOverflow(m, 'notebook');
    if (tag === 'iphone') await m.screenshot({ path: path.join(shots, '52-mobile-notebook.png'), fullPage: true });
    await m.locator('[data-testid=nb-open]').first().tap();
    await m.waitForSelector('[data-testid=word-modal]');
    if (tag === 'iphone') await m.screenshot({ path: path.join(shots, '53-mobile-word-modal.png') });
    log(`${device}: learn → quiz 12/12 → notebook → word details, no horizontal scroll`);
    await mctx.close();
  }

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log('\nVocabulary E2E: all checks passed');
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
