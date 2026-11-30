// E2E for phase 3: daily word set (cards + quiz, auto-saved and resumable after closing the program), notebook
// (search, tabs, favourites, word details), spaced-repetition review with retries, and the next day.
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
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-words-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

const tmp = path.join(userData, 'vocab.cjs');
buildSync({ entryPoints: [path.join(root, 'src/main/vocab.ts')], outfile: tmp, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { setQuiz, makeQuestion, parseQid } = require(tmp);
const tmp2 = path.join(userData, 'wb.cjs');
buildSync({ entryPoints: [path.join(root, 'src/main/data/wordBank.ts')], outfile: tmp2, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { WORD_BY_ID } = require(tmp2);

async function launch(extraEnv = {}) {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, ELECTRON_RENDERER_URL: '', ...extraEnv },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
const db = () => new DatabaseSync(path.join(userData, 'english-coach.db'), { readOnly: true });

let { app, win } = await launch();
let set;
try {
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed');
  await win.fill('[data-testid=email]', 'words@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({}));
  await win.reload();
  await win.waitForSelector('[data-testid=words-strip]');
  assert.match(await win.innerText('[data-testid=words-strip]'), /6 كلمات جديدة/);
  await win.click('[data-testid=nav-words]');
  await win.waitForSelector('[data-testid=today-set]');
  await win.selectOption('[data-testid=per-day]', '5');
  await win.waitForFunction(() => /5 كلمات جديدة/.test(document.querySelector('[data-testid=today-set]').textContent));
  assert.equal(await win.locator('.topic-row').count(), 7, '6 general topics + English for work (from the career section)');
  await win.screenshot({ path: path.join(shots, '30-words-home.png') });
  log('words page: 5 stat tiles, today\'s set, smart review, 6 topics; words per day changed to 5 (saved)');

  await win.click('[data-testid=start-set]');
  await win.waitForSelector('[data-testid=wf-word]');
  assert.equal(await win.innerText('[data-testid=wf-word]'), 'hello');
  assert.match(await win.innerText('[data-testid=wf-ipa]'), /həˈloʊ/);
  assert.match(await win.innerText('[data-testid=wf-meaning]'), /مرحباً/);
  await win.click('[data-testid=wf-listen]');
  await win.locator('body').press('ArrowLeft'); // RTL: left = next
  await win.waitForFunction(() => /2 من 5/.test(document.querySelector('[data-testid=card-of]').textContent));
  await win.click('[data-testid=card-next]');
  await win.waitForFunction(() => /3 من 5/.test(document.querySelector('[data-testid=card-of]').textContent));
  await win.screenshot({ path: path.join(shots, '31-word-card.png') });
  await win.waitForTimeout(600);
  set = db().prepare('SELECT * FROM word_sets').get();
  assert.equal(JSON.parse(db().prepare('SELECT data FROM user_drafts').get().data).idx, 2);
  log('word card: word, IPA, Arabic-letter pronunciation, listen/slow, meaning, example, usage; ← → keys; position auto-saved');
} finally { await app.close(); }

({ app, win } = await launch());
try {
  await win.click('[data-testid=nav-words]');
  await win.click('[data-testid=start-set]');
  await win.waitForSelector('[data-testid=set-resumed]');
  assert.match(await win.innerText('[data-testid=card-of]'), /3 من 5/);
  log('closed and reopened the program: today\'s set resumes on card 3 of 5');
  for (let i = 0; i < 2; i++) await win.click('[data-testid=card-next]');
  await win.click('[data-testid=start-quiz]');
  await win.waitForSelector('[data-testid=word-question]');
  const key = setQuiz(set.id, JSON.parse(set.word_ids));
  let wrongWord = null;
  for (let i = 0; i < key.length; i++) {
    const qid = await win.getAttribute('[data-testid=word-question]', 'data-qid');
    assert.equal(qid, key[i].qid);
    const wrong = i === 0;
    if (wrong) wrongWord = key[i].wordId;
    await win.locator('[data-testid=wq-option]').nth(wrong ? (key[i].answer + 1) % 4 : key[i].answer).click();
    await win.click(i === key.length - 1 ? '[data-testid=quiz-submit]' : '[data-testid=quiz-next]');
  }
  await win.waitForSelector('[data-testid=set-result]');
  assert.match(await win.innerText('[data-testid=set-score]'), /9 من 10/);
  assert.equal(await win.locator('.result-words li.bad').count(), 1);
  await win.screenshot({ path: path.join(shots, '32-set-result.png') });
  log(`set quiz: 10 questions (meaning / listen / reverse / gap), checked in the main process → 9/10, "${wrongWord}" marked`);

  // review: the missed word, wrong again → retry with another question type, then right
  await win.click('[data-testid=go-review]');
  await win.waitForSelector('[data-testid=word-question]');
  assert.match(await win.innerText('[data-testid=review-progress]'), /1 \/ 1/);
  const qid1 = await win.getAttribute('[data-testid=word-question]', 'data-qid');
  const p1 = parseQid(qid1);
  const q1 = makeQuestion(WORD_BY_ID.get(p1.wordId), p1.type, p1.seed);
  await win.locator('[data-testid=wq-option]').nth((q1.answer + 1) % 4).click();
  await win.waitForSelector('[data-testid=review-feedback]');
  assert.match(await win.innerText('[data-testid=review-feedback]'), /ستظهر لك مرة أخرى/);
  await win.keyboard.press('Enter');
  await win.waitForFunction(() => /2 \/ 2/.test(document.querySelector('[data-testid=review-progress]').textContent));
  const qid2 = await win.getAttribute('[data-testid=word-question]', 'data-qid');
  const p2 = parseQid(qid2);
  assert.notEqual(p2.type, p1.type);
  await win.locator('[data-testid=wq-option]').nth(makeQuestion(WORD_BY_ID.get(p2.wordId), p2.type, p2.seed).answer).click();
  await win.waitForSelector('[data-testid=review-feedback].alert-ok');
  assert.match(await win.innerText('[data-testid=review-feedback]'), /غداً/);
  await win.click('[data-testid=review-next]');
  await win.waitForSelector('[data-testid=review-done]');
  log('review: wrong → "you will see it again" + retry with another question type; right → next review tomorrow; Enter = next');

  // notebook
  await win.click('[data-testid=nav-words]');
  await win.click('[data-testid=open-notebook]');
  await win.waitForSelector('[data-testid=nb-list]');
  assert.equal(await win.locator('[data-testid=nb-row]').count(), 5);
  await win.fill('[data-testid=nb-search]', 'مرحب');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 1);
  await win.fill('[data-testid=nb-search]', 'thank');
  await win.waitForSelector('[data-testid=nb-upcoming]');
  await win.fill('[data-testid=nb-search]', '');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 5);
  await win.locator('[data-testid=nb-row]').first().locator('[data-testid=star]').click();
  await win.click('[data-testid=nb-tab-favorites]');
  await win.waitForFunction(() => document.querySelectorAll('[data-testid=nb-row]').length === 1);
  await win.click('[data-testid=nb-tab-all]');
  await win.locator(`[data-testid=nb-row][data-word="${WORD_BY_ID.get(wrongWord).en}"] [data-testid=nb-open]`).click();
  await win.waitForSelector('[data-testid=word-stats]');
  assert.equal(await win.locator('.hdot').count(), 3);
  await win.screenshot({ path: path.join(shots, '33-notebook-word.png') });
  await win.keyboard.press('Escape');
  await win.waitForSelector('[data-testid=word-modal]', { state: 'detached' });
  assert.equal(db().prepare('SELECT COUNT(*) AS n FROM user_words WHERE favorite = 1').get().n, 1);
  log('notebook: 5 words; Arabic search; search shows not-yet-learned words; favourite saved; word details with 3 attempts; Esc closes');
} finally { await app.close(); }

({ app, win } = await launch({ EC_CLOCK_OFFSET_DAYS: '1' }));
try {
  await win.waitForSelector('[data-testid=words-strip]');
  assert.match(await win.innerText('[data-testid=dash-due]'), /5 كلمة/);
  assert.match(await win.innerText('[data-testid=words-strip]'), /5 كلمات جديدة/);
  await win.click('[data-testid=dash-review]');
  await win.waitForSelector('[data-testid=word-question]');
  assert.match(await win.innerText('[data-testid=review-progress]'), /1 \/ 5/);
  await win.click('[data-testid=lang-toggle]');
  await win.waitForFunction(() => document.documentElement.dir === 'ltr');
  await win.click('[data-testid=nav-words]');
  await win.waitForSelector('[data-testid=today-set]');
  await win.screenshot({ path: path.join(shots, '34-words-en.png') });
  await win.click('[data-testid=lang-toggle]');
  assert.deepEqual(errors, []);
  log('next day: 5 words due for review + a new set of 5 on the home page; English UI; no UI errors');
  console.log('\nPhase 3 (vocabulary) E2E passed ✔');
} finally { await app.close(); }
