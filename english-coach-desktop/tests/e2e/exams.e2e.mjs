// E2E for phase 6: exams, personalised reviews, stage promotion, level & progress — in the real program.
// The clock is moved forward with EC_CLOCK_OFFSET_DAYS (tests only) to reach day 7 (weekly) and day 30 (monthly).
// Correct answers are read from the program's own database (they never reach the UI before submitting).
// Pronunciation: Chromium's fake microphone → 16 kHz WAV → main process → local Azure Speech stand-in.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-exams-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

// ---------- Azure Speech stand-in (pronunciation scored against the reference sentence) ----------
const stt = [];
const azureSrv = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (req.url.startsWith('/stt')) {
      const a = JSON.parse(Buffer.from(req.headers['pronunciation-assessment'], 'base64').toString());
      stt.push({ riff: body.subarray(0, 4).toString(), ref: a.ReferenceText });
      const words = a.ReferenceText.replace(/[.?!,]/g, '').split(' ');
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ RecognitionStatus: 'Success', DisplayText: a.ReferenceText, NBest: [{ Confidence: 0.9, Lexical: a.ReferenceText.toLowerCase(), Display: a.ReferenceText, AccuracyScore: 84, FluencyScore: 88, CompletenessScore: 100, PronScore: 85,
        Words: words.map((w, i) => ({ Word: w.toLowerCase(), AccuracyScore: i === 0 ? 52 : 92, ErrorType: 'None' })) }] }));
    }
    res.writeHead(500); res.end();
  });
});
await new Promise((r) => azureSrv.listen(0, r));
const AZURE = { EC_AZURE_SPEECH_KEY: 'azure-standin-key', EC_AZURE_STT_URL: `http://127.0.0.1:${azureSrv.address().port}/stt`, EC_AZURE_TTS_URL: `http://127.0.0.1:${azureSrv.address().port}/tts` };

async function launch(env = {}) {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, EC_FAKE_MEDIA: '1', ELECTRON_RENDERER_URL: '', ...env },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error' && !/tts|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  return { app, win };
}
const dbFile = path.join(userData, 'english-coach.db');
const readDb = (sql, ...a) => { const db = new DatabaseSync(dbFile, { readOnly: true }); try { return db.prepare(sql).all(...a); } finally { db.close(); } };
const examItems = (id) => JSON.parse(readDb('SELECT items FROM exams WHERE id = ?', id)[0].items);
const reviewItems = (id) => JSON.parse(readDb('SELECT items FROM exam_reviews WHERE id = ?', id)[0].items);
const examIdFromUrl = async (win) => Number((await win.evaluate(() => location.hash)).match(/\/exams\/(\d+)/)[1]);

/** Answer the question on screen. `wrong` picks a wrong option. Speaking: record with the fake mic, or skip. */
async function answerCurrent(win, it, { wrong = false, speak = 'record' } = {}) {
  if (it.kind === 'speak') {
    if (speak === 'record') {
      await win.click('[data-testid=speak-record]');
      await win.waitForTimeout(700);
      await win.click('[data-testid=speak-record]');
      await win.waitForSelector('[data-testid=speak-score]', { timeout: 20_000 });
    } else {
      await win.click('[data-testid=speak-skip]');
      await win.waitForSelector('[data-testid=speak-skipped]');
    }
    return;
  }
  const sel = it.kind.startsWith('word_') ? '[data-testid=wq-option]' : '[data-testid=exam-option]';
  const pick = wrong ? (it.answer + 1) % it.options.length : it.answer;
  await win.locator(sel).nth(pick).click();
  await win.waitForSelector(`${sel}.selected`);
}
async function takeExam(win, items, opts, from = 0, to = items.length) {
  for (let i = from; i < to; i++) {
    assert.match(await win.innerText('[data-testid=exam-counter]'), new RegExp(`${i + 1}\\D+${items.length}`));
    await answerCurrent(win, items[i], opts(items[i]));
    if (i < items.length - 1 && i < to - 1) await win.click('[data-testid=exam-next]');
  }
}
async function submit(win) {
  await win.click('[data-testid=exam-submit]');
  await win.click('[data-testid=confirm-yes]');
  await win.waitForSelector('[data-testid=exam-report]', { timeout: 20_000 });
}

// ---- day 0: account, placement; exams locked with honest dates; empty progress ----
let { app, win } = await launch();
try {
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed Salah');
  await win.fill('[data-testid=email]', 'exams@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({}));
  await win.click('[data-testid=nav-exams]');
  await win.waitForSelector('[data-testid=status-weekly]');
  assert.match(await win.innerText('[data-testid=status-weekly]'), /7 يوم/);
  assert.match(await win.innerText('[data-testid=status-monthly]'), /30 يوم/);
  assert.equal(await win.locator('[data-testid=start-weekly]').count(), 0, 'no start button while locked');
  assert.match(await win.innerText('[data-testid=stage-card]'), /70%.*60%/s);
  await win.click('[data-testid=nav-progress]');
  await win.waitForSelector('[data-testid=totals]');
  assert.match(await win.innerText('[data-testid=t-exams]'), /0 \/ 0/);
  await win.waitForSelector('[data-testid=no-study]');
  log('day 0: weekly exam opens in 7 days, monthly in 30 (no start button); promotion rule shown; progress page with real zeros');
} finally { await app.close(); }

// ---- day 7: weekly exam with Azure; answers survive closing the program; failing → reviews ----
let examId;
({ app, win } = await launch({ EC_CLOCK_OFFSET_DAYS: '7', ...AZURE }));
try {
  await win.waitForSelector('[data-testid=dash-exams]');
  assert.match(await win.innerText('[data-testid=dash-exams]'), /الأسبوعي متاح الآن/);
  await win.click('[data-testid=dash-open-exams]');
  await win.click('[data-testid=start-weekly]');
  await win.waitForSelector('[data-testid=exam-counter]');
  examId = await examIdFromUrl(win);
  const items = examItems(examId);
  assert.equal(items.length, 27);
  assert.equal(await win.evaluate(async (id) => (await window.coach.exams.get(id)).data.items.some((x) => 'answer' in x), examId), false, 'answers hidden from the UI');
  const plan = (it) => ({ wrong: it.skill === 'listening' });
  await takeExam(win, items, plan, 0, 8);
  await win.screenshot({ path: path.join(shots, '60-exam-question.png') });
  await win.click('[data-testid=exam-next]');
  // close the program mid-exam
  await app.close();
  ({ app, win } = await launch({ EC_CLOCK_OFFSET_DAYS: '7', ...AZURE }));
  await win.click('[data-testid=nav-exams]');
  assert.match(await win.innerText('[data-testid=status-weekly]'), /لم تسلّمه/);
  await win.click('[data-testid=start-weekly]');
  await win.waitForSelector('[data-testid=exam-counter]');
  assert.match(await win.innerText('[data-testid=exam-counter]'), /9\D+27/, 'resumes at the first unanswered question');
  log('day 7: weekly exam (27 questions, 6 skills) — answers hidden from the UI; closed the program after 8 answers and it resumed at question 9');
  await takeExam(win, items, plan, 8);
  const speakItem = items.find((x) => x.kind === 'speak');
  assert.ok(stt.length >= 1 && stt.every((s) => s.riff === 'RIFF'));
  assert.ok(stt.some((s) => s.ref === speakItem.ref), 'pronunciation scored against the target sentence');
  await submit(win);
  assert.match(await win.innerText('[data-testid=report-result]'), /لم تنجح/);
  assert.match(await win.innerText('[data-testid=weaknesses]'), /الاستماع/);
  assert.match(await win.innerText('[data-testid=bar-pronunciation]'), /85%/);
  assert.match(await win.innerText('[data-testid=bar-listening]'), /0%/);
  assert.match(await win.innerText('[data-testid=recommendations]'), /الفيديو والاستماع/);
  await win.waitForSelector('[data-testid=report-reviews]');
  await win.screenshot({ path: path.join(shots, '61-exam-report.png'), fullPage: true });
  log('submitted → report: not passed (listening 0% < 60%), pronunciation 85% from Azure, recommendations with links, personal review created');
  // personal review for listening: first attempt wrong → try again → right → retake unlocked
  await win.click('[data-testid=report-review-link]');
  await win.waitForSelector('[data-testid=review-counter]');
  const reviewId = Number((await win.evaluate(() => location.hash)).match(/review\/(\d+)/)[1]);
  const rItems = reviewItems(reviewId);
  const doReview = async (wrong) => {
    for (let i = 0; i < rItems.length; i++) {
      await answerCurrent(win, rItems[i], { wrong });
      await win.waitForSelector('[data-testid=review-feedback]');
      assert.match(await win.innerText('[data-testid=review-feedback]'), wrong ? /خطأ/ : /صحيح/);
      if (i < rItems.length - 1) await win.click('[data-testid=review-next]');
    }
    await win.click('[data-testid=review-finish]');
    await win.waitForSelector('[data-testid=review-result]');
  };
  await doReview(true);
  assert.match(await win.innerText('[data-testid=review-result]'), /80%/);
  await win.click('[data-testid=review-retry]');
  await win.waitForSelector('[data-testid=review-counter]');
  await doReview(false);
  assert.match(await win.innerText('[data-testid=review-result]'), /100%/);
  await win.click('[data-testid=review-back]');
  await win.waitForSelector('[data-testid=status-weekly]');
  assert.match(await win.innerText('[data-testid=status-weekly]'), /إعادة الامتحان/);
  await win.click('[data-testid=start-weekly]');
  await win.waitForSelector('[data-testid=exam-counter]');
  const retake = examItems(await examIdFromUrl(win));
  await takeExam(win, retake, () => ({}));
  await submit(win);
  assert.match(await win.innerText('[data-testid=report-result]'), /ناجح/);
  log('personal review: instant feedback; 0% → "try again" (answers cleared) → 100% → retake unlocked → retake passed');
} finally { await app.close(); }

// ---- day 30: monthly exam without Azure (pronunciation skipped, honestly not assessed) → promotion ----
({ app, win } = await launch({ EC_CLOCK_OFFSET_DAYS: '30' }));
try {
  await win.click('[data-testid=nav-exams]');
  const before = await win.innerText('[data-testid=stage-title]');
  await win.click('[data-testid=start-monthly]');
  await win.waitForSelector('[data-testid=exam-counter]');
  const items = examItems(await examIdFromUrl(win));
  assert.equal(items.length, 43);
  await takeExam(win, items, (it) => ({ speak: 'skip', wrong: false }));
  await submit(win);
  await win.waitForSelector('[data-testid=promotion]');
  assert.match(await win.innerText('[data-testid=promotion]'), new RegExp(before));
  assert.match(await win.innerText('[data-testid=bar-pronunciation]'), /لم يُقيَّم/);
  assert.match(await win.innerText('[data-testid=comparison]'), /أول امتحان شهري/);
  await win.waitForSelector('[data-testid=development]');
  await win.screenshot({ path: path.join(shots, '62-monthly-promotion.png') });
  await win.click('[data-testid=nav-exams]');
  await win.waitForSelector('[data-testid=stage-title]');
  assert.notEqual(await win.innerText('[data-testid=stage-title]'), before, 'stage advanced');
  assert.equal(await win.locator('[data-testid=history-item]').count(), 3);
  log(`day 30: monthly exam (43 questions, pronunciation skipped without Azure → "not assessed") passed → promoted from «${before}» to the next stage; history shows 3 exams`);
  // level & progress (three study days added to the database to see the 30-day chart)
  const day = (n) => { const d = new Date(Date.now() + (30 + n) * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const wdb = new DatabaseSync(dbFile);
  wdb.prepare('INSERT OR REPLACE INTO study_days (user_id, study_date, minutes) VALUES (1, ?, 40), (1, ?, 65), (1, ?, 25)').run(day(-2), day(-1), day(0));
  wdb.close();
  await win.click('[data-testid=nav-progress]');
  await win.waitForSelector('[data-testid=minutes-chart] svg');
  assert.equal(await win.locator('[data-testid=minutes-chart] .viz-bar').count(), 3);
  assert.match(await win.innerText('[data-testid=t-streak]'), /3/);
  assert.match(await win.innerText('[data-testid=t-time]'), /2 س 10 د/);
  assert.match(await win.innerText('[data-testid=progress-level]'), /^مبتدئ$/, 'level raised by the promotion (Pre-A1 → A1)');
  await win.waitForSelector('[data-testid=overall-chart] svg');
  assert.match(await win.innerText('[data-testid=t-exams]'), /2 \/ 3/);
  assert.equal(await win.locator('[data-testid=overall-chart] .viz-mark.ringed').count(), 3);
  assert.equal(await win.locator('[data-testid=multiple-listening] .viz-mark.ringed').count(), 3);
  assert.match(await win.innerText('[data-testid=bar-listening]'), /100%/);
  await win.screenshot({ path: path.join(shots, '63-progress.png') });
  await win.locator('[data-testid=minutes-chart]').scrollIntoViewIfNeeded();
  await win.screenshot({ path: path.join(shots, '64-progress-minutes-skills.png') });
  await win.locator('[data-testid=exam-progress]').evaluate((el) => el.scrollIntoView());
  await win.screenshot({ path: path.join(shots, '65-progress-exam-charts.png') });
  await win.click('[data-testid=toggle-table]');
  await win.waitForSelector('[data-testid=progress-table]');
  assert.equal(await win.locator('[data-testid=progress-table] tbody tr').count(), 3);
  await win.click('[data-testid=lang-toggle]');
  await win.waitForSelector('text=Level & progress');
  await win.click('[data-testid=lang-toggle]');
  assert.deepEqual(errors, []);
  log('level & progress: level raised to A1 by the promotion, study time + streak + 30-day minutes chart, exams passed 2/3, overall line + six skill charts (3 points each), table view, skill levels; Arabic/English; no UI errors');
  console.log('\nPhase 6 (exams + progress) E2E passed ✔');
} finally { await app.close(); azureSrv.close(); }
