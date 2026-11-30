// E2E for phase 2: a whole daily lesson in the real program — timers (start/pause/resume, Space key), the six activities,
// in-activity progress saved and restored after closing the program, completion, words/streak on home, one lesson per day.
// Timers are sped up for the test only (EC_LESSON_TIME_SCALE; ignored by the installed program).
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
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-les-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];
const SCALE = '0.004'; // 10-minute activity → 2.4 s

const tmp = path.join(userData, 'course.cjs');
buildSync({ entryPoints: [path.join(root, 'src/main/data/course.ts')], outfile: tmp, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { getDay, reviewItems } = require(tmp);
const D1 = getDay(1);

async function launch(extraEnv = {}) {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, EC_FAKE_MEDIA: '1', EC_LESSON_TIME_SCALE: SCALE, ELECTRON_RENDERER_URL: '', ...extraEnv },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
const db = () => new DatabaseSync(path.join(userData, 'english-coach.db'), { readOnly: true });
const until = async (win, fn, arg) => win.waitForFunction(fn, arg, { timeout: 20_000 });
/** Start the current activity's timer if needed, run the task, wait for "activity done". */
async function ensureStarted(win) {
  if (await win.locator('[data-testid=overlay-start]').count()) await win.click('[data-testid=overlay-start]');
  await win.waitForSelector('[data-testid=activity-overlay]', { state: 'detached' });
}
async function finishActivity(win, nextKey) {
  await win.waitForSelector('[data-testid=activity-done]', { timeout: 20_000 });
  if (nextKey) { await win.click('[data-testid=next-activity]'); await win.waitForSelector(`[data-testid=step-${nextKey}].selected`); }
}
const pick = (win, sel, i, choice) => win.locator(sel).nth(i).locator('[data-testid=choice]').nth(choice).click();

let { app, win } = await launch();
try {
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed Salah');
  await win.fill('[data-testid=email]', 'lessons@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({})); // placement itself is covered by account.e2e
  await win.reload();
  await win.waitForSelector('[data-testid=today-box]');
  assert.match(await win.innerText('[data-testid=today-box]'), /اليوم 1 من 7/);
  assert.equal(await win.locator('a.plan-item').count(), 6, 'plan parts open the lesson');
  await win.click('[data-testid=start-lesson]');
  await win.waitForSelector('[data-testid=day-title]');
  assert.match(await win.innerText('[data-testid=day-title]'), /التحيات/);
  assert.ok(await win.isVisible('[data-testid=activity-overlay]'));
  assert.ok(await win.isDisabled('[data-testid=step-vocabulary]'), 'activities go in order');
  await win.screenshot({ path: path.join(shots, '20-lesson-start.png') });
  log('home → "start today\'s lesson" (day 1 of 7); content is covered until the timer starts; later activities locked');

  // ---- 1. listening: Space starts the timer; pause/resume ----
  await win.locator('body').press('Space');
  await win.waitForSelector('[data-testid=timer-pause]');
  await win.click('[data-testid=timer-pause]');
  await win.waitForSelector('[data-testid=timer-resume]');
  assert.ok(await win.isVisible('[data-testid=activity-overlay]'), 'paused → content covered again');
  await win.click('[data-testid=timer-resume]');
  await win.click('[data-testid=play-dialogue]');
  await win.waitForSelector('.dline.active');
  await win.click('[data-testid=play-dialogue]');
  for (let i = 0; i < D1.listening.questions.length; i++) await pick(win, '[data-testid=listening-question]', i, D1.listening.questions[i].answer);
  await win.click('[data-testid=task-submit]');
  await win.waitForSelector('[data-testid=task-result]');
  assert.match(await win.innerText('[data-testid=task-result]'), new RegExp(`${D1.listening.questions.length} من ${D1.listening.questions.length}`));
  await finishActivity(win, 'vocabulary');
  log('listening: Space key starts the timer, pause covers the content, resume; dialogue plays line by line; 3/3 checked in the main process');

  // ---- 2. vocabulary: open every card (auto-submit) ----
  await ensureStarted(win);
  const cards = win.locator('[data-testid=flip]');
  for (let i = 0; i < D1.vocabulary.length; i++) await cards.nth(i).click();
  await win.waitForSelector('[data-testid=task-result]');
  await finishActivity(win, 'video');
  log(`vocabulary: ${D1.vocabulary.length} flashcards opened (pronunciation, meaning, example) → done`);

  // ---- 3. video: watch part, answer one, then CLOSE the program mid-activity ----
  await ensureStarted(win);
  await win.click('[data-testid=scene-next]');
  await win.click('[data-testid=scene-next]');
  await pick(win, '[data-testid=translate-question]', 0, D1.video.translate[0].answer);
  await win.waitForTimeout(700); // drafts are saved 250 ms after a change
} finally { await app.close(); }
{
  const d = db();
  const draft = JSON.parse(d.prepare("SELECT data FROM daily_drafts WHERE activity_key = 'video'").get().data);
  assert.equal(draft.idx, 2);
  assert.equal(draft.answers['0'], D1.video.translate[0].answer);
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM daily_activities WHERE running_since IS NOT NULL').get().n, 0, 'closing the program paused the timer');
  d.close();
  log('closed the program in the middle of the video: scene position + answer saved in the database; timer paused automatically');
}

({ app, win } = await launch());
try {
  await win.waitForSelector('[data-testid=today-box]');
  assert.match(await win.innerText('[data-testid=today-box]'), /استكمل الدرس · \d+%/);
  await win.click('[data-testid=start-lesson]');
  await win.waitForSelector('[data-testid=resumed]');
  assert.ok(await win.locator('[data-testid=step-video].selected').count());
  assert.equal(await win.locator('[data-testid=translate-question]').nth(0).locator('.option.selected').count(), 1, 'answer restored');
  await ensureStarted(win);
  assert.match(await win.innerText('.scene'), /3 من/);
  log('reopened: "continue lesson · N%" on home; lesson resumes on the video with the scene position and the answer restored');

  for (let i = 0; i < 10; i++) { if (await win.isDisabled('[data-testid=scene-next]')) break; await win.click('[data-testid=scene-next]'); }
  await win.waitForSelector('[data-testid=watched]');
  for (let i = 1; i < D1.video.translate.length; i++) await pick(win, '[data-testid=translate-question]', i, D1.video.translate[i].answer);
  await win.click('[data-testid=task-submit]');
  await win.waitForSelector('[data-testid=task-result]');
  await finishActivity(win, 'conversation');
  log('video: scene watched to the end with bilingual subtitles, sentences translated');

  // ---- 4. conversation: typed replies (wrong → try again → hint), recorded voice ----
  await ensureStarted(win);
  await win.fill('[data-testid=reply-input]', 'banana');
  await win.click('[data-testid=reply-send]');
  assert.match(await win.innerText('[data-testid=reply-feedback]'), /حاول مرة أخرى/);
  await win.click('[data-testid=reply-hint]');
  assert.match(await win.innerText('[data-testid=hint-text]'), new RegExp(D1.conversation.turns[0].reply.split(' ')[0]));
  await win.click('[data-testid=reply-record]');
  await win.waitForTimeout(600);
  await win.click('[data-testid=reply-record]');
  await win.waitForSelector('[data-testid=reply-record-play]');
  for (let i = 0; i < D1.conversation.turns.length; i++) {
    await win.fill('[data-testid=reply-input]', D1.conversation.turns[i].reply.replaceAll('{name}', 'Ahmed'));
    await win.click('[data-testid=reply-send]');
    await until(win, (n) => document.querySelectorAll('.msg.me').length === n, i + 1);
  }
  const items = win.locator('[data-testid=repeat-item]');
  for (let i = 0; i < D1.conversation.repeat.length; i++) {
    await items.nth(i).locator('[data-testid=repeat-listen]').click();
    await items.nth(i).locator('[data-testid=repeat-record]').click();
    await win.waitForTimeout(500);
    await items.nth(i).locator('[data-testid=repeat-record]').click();
    await until(win, (n) => document.querySelectorAll('.repeat-list li.done').length === n, i + 1);
  }
  await win.waitForSelector('[data-testid=task-result]');
  await win.screenshot({ path: path.join(shots, '21-lesson-conversation.png') });
  await finishActivity(win, 'review');
  const conv = JSON.parse(db().prepare("SELECT result FROM daily_activities WHERE activity_key = 'conversation'").get().result);
  assert.ok(conv.recorded >= D1.conversation.repeat.length);
  log(`conversation: wrong reply → "try again" + hint; ${D1.conversation.turns.length} typed replies accepted; each repeat sentence recorded from the microphone (${conv.recorded} recordings)`);

  // ---- 5. review + 6. quiz ----
  await ensureStarted(win);
  const rv = reviewItems(1);
  for (let i = 0; i < rv.length; i++) {
    await win.locator('[data-testid=review-option]').nth(rv[i].answer).click();
    await win.click(i === rv.length - 1 ? '[data-testid=task-submit]' : '[data-testid=review-next]');
  }
  await win.waitForSelector('[data-testid=task-result]');
  await finishActivity(win, 'quiz');
  await ensureStarted(win);
  const qs = win.locator('[data-testid=quiz-question]');
  for (let i = 0; i < D1.quiz.length; i++) await qs.nth(i).locator('[data-testid=quiz-option]').nth(i === 0 ? (D1.quiz[0].answer + 1) % D1.quiz[0].options.length : D1.quiz[i].answer).click();
  await win.click('[data-testid=task-submit]');
  await win.waitForSelector('[data-testid=task-result]');
  assert.match(await win.innerText('[data-testid=task-result]'), new RegExp(`${D1.quiz.length - 1} من ${D1.quiz.length}`));
  assert.equal(await qs.nth(0).locator('.option.wrong').count(), 1);
  log(`review ${rv.length} words; quiz graded in the main process (${D1.quiz.length - 1}/${D1.quiz.length}, the wrong answer marked)`);

  // ---- complete ----
  await win.waitForSelector('[data-testid=all-done]', { timeout: 20_000 });
  await win.click('[data-testid=complete-lesson]');
  await win.waitForSelector('[data-testid=lesson-complete]');
  await win.screenshot({ path: path.join(shots, '22-lesson-complete.png') });
  await win.click('[data-testid=go-home]');
  await win.waitForSelector('[data-testid=today-box]');
  assert.match(await win.innerText('[data-testid=stat-words]'), new RegExp(String(D1.vocabulary.length)));
  assert.match(await win.innerText('[data-testid=stat-streak]'), /1/);
  assert.match(await win.innerText('[data-testid=today-box]'), /الدرس التالي يُفتح غداً/);
  assert.match(await win.innerText('[data-testid=hero]'), /الدرس 2 من 20/);
  await win.click('[data-testid=nav-lessons]');
  await win.waitForSelector('[data-testid=day-1]');
  assert.match(await win.innerText('[data-testid=day-1-status]'), /مكتمل/);
  assert.match(await win.innerText('[data-testid=day-2-status]'), /يُفتح غداً/);
  assert.equal(db().prepare('SELECT COUNT(*) AS n FROM daily_drafts').get().n, 0);
  log(`lesson completed: ${D1.vocabulary.length} words learned, streak 1, stage lesson 2 of 20; day 2 "opens tomorrow"; drafts cleared`);
} finally { await app.close(); }

// ---- the next day ----
({ app, win } = await launch({ EC_CLOCK_OFFSET_DAYS: '1' }));
try {
  await win.waitForSelector('[data-testid=today-box]');
  assert.match(await win.innerText('[data-testid=today-box]'), /اليوم 2 من 7/);
  await win.click('[data-testid=nav-lessons]');
  assert.match(await win.innerText('[data-testid=day-2-status]'), /متاح الآن/);
  await win.click('[data-testid=open-day-1]');
  await win.waitForSelector('[data-testid=day-title]');
  assert.equal(await win.locator('[data-testid=activity-overlay]').count(), 0, 'a completed lesson is open for review');
  await win.click('[data-testid=nav-lessons]');
  await win.click('[data-testid=open-day-2]');
  await win.waitForSelector('[data-testid=day-title]');
  assert.match(await win.innerText('[data-testid=day-title]'), /التعارف|نفسك/);
  await win.click('[data-testid=lang-toggle]');
  await win.waitForFunction(() => document.documentElement.dir === 'ltr');
  await win.screenshot({ path: path.join(shots, '23-lesson-day2-en.png') });
  await win.click('[data-testid=lang-toggle]');
  assert.deepEqual(errors, []);
  log('next day: day 2 available, day 1 reviewable; English UI works; no UI errors');
  console.log('\nPhase 2 (daily lessons) E2E passed ✔');
} finally { await app.close(); }
