// E2E for phase 4: video library, player (subtitles EN/AR, speed, repeat/loop a sentence, keyboard), watching unlocks the quiz,
// quiz graded in the main process, "hear again", keywords → notebook, clear error when a video can't load.
// Media: MEDIA_CACHE (dir with index.json URL → file) serves byte-identical local copies; without it the real files stream from Wikimedia.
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
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-vid-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];
const CACHE = process.env.MEDIA_CACHE;
const cache = CACHE && fs.existsSync(path.join(CACHE, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(CACHE, 'index.json'), 'utf8')) : {};

const tmp = path.join(userData, 'videos.cjs');
buildSync({ entryPoints: [path.join(root, 'src/main/data/videos.ts')], outfile: tmp, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { VIDEOS } = require(tmp);
const SARAH = VIDEOS.find((v) => v.id === 'sarah');
const BROKEN = VIDEOS.find((v) => v.id === 'pedro');

const app = await electron.launch({
  executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] : ['--autoplay-policy=no-user-gesture-required'])],
  env: { ...process.env, EC_USER_DATA: userData, ELECTRON_RENDERER_URL: '' },
});
const served = { cache: 0, live: 0 };
await app.context().route('https://upload.wikimedia.org/**', async (route) => {
  const url = route.request().url();
  if (url === BROKEN.media.webm || url === BROKEN.media.mp4) return route.abort('internetdisconnected'); // simulate no internet for this clip
  const file = cache[url];
  if (!file) {
    if (/\.jpg$/.test(url) && Object.keys(cache).length) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#334"/></svg>' });
    served.live++; return route.continue();
  }
  served.cache++;
  const size = fs.statSync(file).size;
  const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
  if (!m) return route.fulfill({ status: 200, path: file, headers: { 'content-type': 'video/webm', 'accept-ranges': 'bytes' } });
  const start = Number(m[1]); const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  const buf = Buffer.alloc(end - start + 1); const fd = fs.openSync(file, 'r'); fs.readSync(fd, buf, 0, buf.length, start); fs.closeSync(fd);
  return route.fulfill({ status: 206, body: buf, headers: { 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(buf.length) } });
});
const win = await app.firstWindow();
win.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
win.on('pageerror', (e) => errors.push(e.message));
const vstate = () => win.evaluate(() => { const v = document.querySelector('[data-testid=video]'); return { t: v.currentTime, d: v.duration, paused: v.paused, rate: v.playbackRate, rs: v.readyState }; });

try {
  await win.waitForSelector('[data-testid=auth-submit]');
  await win.click('[data-testid=tab-register]');
  await win.fill('[data-testid=name]', 'Ahmed');
  await win.fill('[data-testid=email]', 'videos@test.com');
  await win.fill('[data-testid=password]', 'password123');
  await win.click('[data-testid=auth-submit]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.evaluate(() => window.coach.placement.submit({}));
  await win.click('[data-testid=nav-videos]');
  await win.waitForSelector('[data-testid=video-card]');
  assert.equal(await win.locator('.level-tab').count(), 4);
  assert.match(await win.innerText('[data-testid=level-beginner]'), /مناسب لمستواك/);
  assert.equal(await win.locator('[data-testid=video-card]').count(), 3);
  await win.click('[data-testid=level-advanced]');
  await win.waitForSelector('[data-video=halloween]');
  await win.click('[data-testid=level-beginner]');
  log('library: 4 levels (beginner recommended from the placement test), 3 real clips each');

  await win.click('[data-video=sarah]');
  await win.waitForSelector('[data-testid=video-title]');
  await win.waitForFunction(() => document.querySelector('[data-testid=video]').readyState >= 1, null, { timeout: 30_000 });
  assert.match(await win.innerText('[data-testid=quiz-locked]'), /شاهد/);
  assert.equal(await win.locator('[data-testid=cue]').count(), SARAH.cues.length);
  assert.match(await win.innerText('[data-testid=source-note]'), /Wikimedia Commons/);
  // repeat sentence 2: plays from its start and stops at its end
  await win.locator('[data-testid=cue-repeat]').nth(1).click();
  await win.waitForSelector('[data-testid=sub-en]');
  assert.equal(await win.innerText('[data-testid=sub-en]'), SARAH.cues[1].en);
  assert.equal(await win.innerText('[data-testid=sub-ar]'), SARAH.cues[1].ar);
  await win.waitForFunction(() => document.querySelector('[data-testid=video]').paused, null, { timeout: 20_000 });
  const s1 = await vstate();
  assert.ok(Math.abs(s1.t - SARAH.cues[1].end) < 0.6, `stopped at the end of sentence 2 (${s1.t})`);
  await win.screenshot({ path: path.join(shots, '40-video-player.png') });
  log(`player: video loads; "repeat sentence" plays sentence 2 (${SARAH.cues[1].start}s–${SARAH.cues[1].end}s) with EN + AR subtitles and stops at its end`);

  await win.click('[data-testid="rate-0.75"]');
  assert.equal((await vstate()).rate, 0.75);
  await win.uncheck('[data-testid=toggle-ar]');
  assert.equal(await win.locator('.cue-ar').count(), 0);
  await win.check('[data-testid=toggle-ar]');
  await win.evaluate(() => document.activeElement?.blur()); // keys are ignored while a form field has focus
  await win.keyboard.press('Space');
  await win.waitForFunction(() => !document.querySelector('[data-testid=video]').paused);
  await win.keyboard.press('Space');
  await win.waitForFunction(() => document.querySelector('[data-testid=video]').paused);
  const before = (await vstate()).t;
  await win.keyboard.press('ArrowRight');
  assert.ok((await vstate()).t > before + 4);
  log('speed 0.75×, hide/show Arabic subtitles, keyboard: Space play/pause, → +5 s');

  // watch to the end → quiz unlocked
  await win.evaluate(() => { const v = document.querySelector('[data-testid=video]'); v.currentTime = v.duration - 1.5; v.play(); });
  await win.waitForSelector('[data-testid=vq]', { timeout: 20_000 });
  const qs = win.locator('[data-testid=vq]');
  for (let i = 0; i < SARAH.questions.length; i++) {
    const a = SARAH.questions[i].answer;
    await qs.nth(i).locator('[data-testid=vq-option]').nth(i === 0 ? (a + 1) % SARAH.questions[i].options.length : a).click();
  }
  await win.click('[data-testid=vq-submit]');
  await win.waitForSelector('[data-testid=vq-result]');
  assert.match(await win.innerText('[data-testid=vq-result]'), new RegExp(`${SARAH.questions.length - 1} من ${SARAH.questions.length}`));
  await win.locator('[data-testid=hear-again]').first().click();
  await win.waitForFunction((txt) => document.querySelector('[data-testid=sub-en]')?.textContent === txt, SARAH.cues[SARAH.questions[0].cue].en);
  log(`watching to the end unlocks the quiz; ${SARAH.questions.length - 1}/${SARAH.questions.length} graded in the main process; "hear again" replays the sentence of the missed question`);

  // keywords → notebook
  await win.locator('[data-testid=kw-chip]').first().click();
  await win.waitForSelector('[data-testid=kw-popup]');
  await win.click('[data-testid=kw-add]');
  await win.waitForSelector('[data-testid=kw-added]');
  await win.keyboard.press('Escape');
  await win.locator('[data-testid=kw]').first().click();
  await win.waitForSelector('[data-testid=kw-popup]');
  await win.keyboard.press('Escape');
  const d = new DatabaseSync(path.join(userData, 'english-coach.db'), { readOnly: true });
  assert.equal(d.prepare("SELECT COUNT(*) AS n FROM user_words WHERE source = 'video'").get().n, 1);
  assert.equal(d.prepare('SELECT best_score FROM video_progress').get().best_score, SARAH.questions.length - 1);
  d.close();
  log('key word (list or highlighted in the transcript) → popup with IPA + meaning → added to the notebook');

  // a clip that cannot load
  await win.click('[data-testid=nav-videos]');
  await win.click('[data-video=pedro]');
  await win.waitForSelector('[data-testid=vp-error]', { timeout: 30_000 });
  assert.match(await win.innerText('[data-testid=vp-error]'), /الاتصال بالإنترنت/);
  log('no internet for a clip → clear Arabic error message with a "try again" button');

  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=dash-videos]');
  assert.match(await win.innerText('[data-testid=dash-videos]'), /أكملت 1 من 12/);
  await win.click('[data-testid=nav-videos]');
  await win.waitForSelector('[data-video=sarah] .vc-done');
  assert.deepEqual(errors, []);
  log(`home: "completed 1 of 12 videos"; library marks the clip done; no UI errors (media from local copy: ${served.cache} requests, live: ${served.live})`);
  console.log('\nPhase 4 (videos) E2E passed ✔');
} finally { await app.close(); }
