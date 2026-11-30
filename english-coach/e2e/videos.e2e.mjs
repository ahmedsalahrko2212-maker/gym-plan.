// E2E for the video listening section (phase 4). Run `npm run build` first.
//
// Videos are real files on Wikimedia Commons. Wikimedia rate-limits shared cloud IPs, so this test can serve
// byte-identical local copies of the same files (MEDIA_CACHE=dir with index.json mapping URL → file), with
// HTTP Range support like the real server. One clip is always played live from upload.wikimedia.org.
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
const { VIDEOS } = await import(path.join(root, 'server/src/data/videos.js'));
const shots = path.join(root, 'e2e', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const CACHE = process.env.MEDIA_CACHE;
const cacheIndex = CACHE && fs.existsSync(path.join(CACHE, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(CACHE, 'index.json'), 'utf8')) : {};
const LIVE_VIDEO = process.env.LIVE_VIDEO || 'pedro';
const SKIP_LIVE = process.env.SKIP_LIVE === '1';
const served = { cache: new Set(), live: new Set() };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ec-videos-'));
const PORT = 3459;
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
const sarah = VIDEOS.find((v) => v.id === 'sarah');
const live = VIDEOS.find((v) => v.id === LIVE_VIDEO);

async function useMediaCache(ctx) {
  await ctx.route('https://upload.wikimedia.org/**', async (route) => {
    const url = route.request().url();
    const file = cacheIndex[url];
    if (url === live.media.webm) { served.live.add(url); return route.continue(); }
    if (!file || !fs.existsSync(file)) {
      // Thumbnails not in the local copy: a placeholder keeps the shared IP's Wikimedia quota for the live video.
      if (/\.jpg$/.test(url)) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#334"/></svg>' });
      served.live.add(url); return route.continue();
    }
    served.cache.add(url);
    const size = fs.statSync(file).size;
    const type = file.endsWith('.webm') ? 'video/webm' : file.endsWith('.jpg') ? 'image/jpeg' : 'video/quicktime';
    const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
    if (!m) return route.fulfill({ status: 200, path: file, headers: { 'content-type': type, 'accept-ranges': 'bytes' } });
    const start = Number(m[1]);
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(end - start + 1); fs.readSync(fd, buf, 0, buf.length, start); fs.closeSync(fd);
    return route.fulfill({ status: 206, body: buf, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(buf.length) } });
  });
}

async function newUser(ctx, name, email) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|status of 40[0139]|status of 429/.test(m.text())) errors.push(`console: ${m.text()}`); });
  await page.goto(`${BASE}/login`);
  assert.equal((await page.request.post(`${BASE}/api/auth/register`, { data: { name, email, password: 'password123' } })).status(), 201);
  await page.request.post(`${BASE}/api/placement/submit`, { data: { answers: {} } });
  return page;
}
const vstate = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-testid=video]');
  return { t: v.currentTime, paused: v.paused, rate: v.playbackRate, ready: v.readyState, dur: v.duration, src: v.currentSrc, err: v.error?.code ?? null };
});
const waitFor = async (page, fn, arg, timeout = 30_000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(o <= 0, `horizontal overflow ${o}px on ${where}`);
};

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  // ======================= Desktop =======================
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await useMediaCache(ctx);
  const page = await newUser(ctx, 'Ahmed', 'videos@test.com');

  await page.goto(`${BASE}/videos`);
  await page.waitForSelector('[data-testid=video-card]');
  assert.equal(await page.locator('.level-tab').count(), 4);
  assert.equal(await page.getAttribute('[data-testid=level-beginner]', 'aria-selected'), 'true', 'beginner recommended for this learner');
  for (const lvl of ['elementary', 'intermediate', 'advanced', 'beginner']) {
    await page.click(`[data-testid=level-${lvl}]`);
    await waitFor(page, (n) => document.querySelectorAll('[data-testid=video-card]').length === n, VIDEOS.filter((v) => v.level === lvl).length);
  }
  await page.screenshot({ path: path.join(shots, '60-videos-list.png'), fullPage: true });
  log('videos page: 4 levels (beginner recommended), 3 videos each');

  let s;
  // ---- Live playback straight from Wikimedia Commons ----
  if (!SKIP_LIVE) {
  await page.goto(`${BASE}/videos/${live.id}`);
  await page.waitForSelector('[data-testid=video]');
  await waitFor(page, () => { const v = document.querySelector('[data-testid=video]'); return v.readyState >= 1 || document.querySelector('[data-testid=vp-error]'); }, null, 90_000);
  assert.equal(await page.locator('[data-testid=vp-error]').count(), 0, 'live video failed to load (Wikimedia rate limit?)');
  s = await vstate(page);
  assert.equal(s.err, null, 'live video loads without a media error');
  assert.ok(Math.abs(s.dur - live.duration) < 1.5, `live duration ${s.dur}`);
  assert.equal(s.src, live.media.webm, 'browser picked the WebM source');
  await page.click('[data-testid=vp-bigplay]');
  await waitFor(page, () => document.querySelector('[data-testid=video]').currentTime > 1.5, null, 60_000);
  assert.equal(await page.innerText('[data-testid=sub-en]'), live.cues.find((c) => c.start < 1.6 && c.end > 1.6).en);
  log(`LIVE: "${live.id}" streamed from upload.wikimedia.org, played, and English subtitles synced`);
  }

  // ---- If Wikimedia refuses the file, the learner sees a clear message ----
  const jessi = VIDEOS.find((v) => v.id === 'jessi');
  for (const u of [jessi.media.webm, jessi.media.mp4]) await page.route(u, (r) => r.fulfill({ status: 429, contentType: 'text/html', body: 'Too many requests' }));
  await page.goto(`${BASE}/videos/jessi`);
  await page.waitForSelector('[data-testid=vp-error]', { timeout: 20_000 });
  assert.match(await page.innerText('[data-testid=vp-error]'), /تعذر تشغيل الفيديو/);
  await page.unrouteAll();
  log('when a video cannot load, the player shows a clear error message');

  // ---- Full feature check on Sarah ----
  await page.goto(`${BASE}/videos/sarah`);
  await page.waitForSelector('[data-testid=video]');
  await waitFor(page, () => document.querySelector('[data-testid=video]').readyState >= 1);
  assert.equal(await page.locator('[data-testid=cue]').count(), sarah.cues.length);
  assert.match(await page.innerText('[data-testid=quiz-locked]'), /شاهد/);
  assert.match(await page.innerText('[data-testid=source-note]'), /Wikimedia Commons/);
  assert.match(await page.innerText('[data-testid=source-note]'), /Public domain/);

  // repeat one sentence: jumps to its start and stops at its end
  const officeIdx = sarah.cues.findIndex((c) => c.en === 'And this is my office.');
  await page.locator('[data-testid=cue-repeat]').nth(officeIdx).click();
  await waitFor(page, () => !document.querySelector('[data-testid=video]').paused);
  await waitFor(page, () => document.querySelector('[data-testid=sub-en]')?.textContent === 'And this is my office.');
  assert.equal(await page.innerText('[data-testid=sub-ar]'), 'وهذا مكتبي.');
  await page.screenshot({ path: path.join(shots, '61-video-player.png') });
  await waitFor(page, () => document.querySelector('[data-testid=video]').paused, null, 15_000);
  s = await vstate(page);
  const oc = sarah.cues[officeIdx];
  assert.ok(s.t >= oc.end - 0.1 && s.t < oc.end + 0.6, `stopped at end of sentence (${s.t.toFixed(2)} vs ${oc.end})`);
  log(`repeat sentence: played "${oc.en}" (${oc.start}s–${oc.end}s) and stopped at ${s.t.toFixed(2)}s; EN + AR subtitles shown`);

  // speed
  await page.click('[data-testid="rate-0.75"]');
  assert.equal((await vstate(page)).rate, 0.75);
  await page.click('[data-testid="rate-0.5"]');
  assert.equal((await vstate(page)).rate, 0.5);
  await page.click('[data-testid="rate-1"]');
  log('speed control: 0.5× / 0.75× / 1× applied to the video');

  // loop a sentence
  const c0 = sarah.cues[0];
  await page.locator('[data-testid=cue-loop]').nth(0).click();
  await page.waitForTimeout(3500);
  s = await vstate(page);
  assert.ok(!s.paused && s.t >= c0.start - 0.1 && s.t <= c0.end + 0.3, `looping inside sentence 1 (${s.t.toFixed(2)})`);
  await page.locator('[data-testid=cue-loop]').nth(0).click();
  log('loop: sentence 1 keeps repeating until loop is turned off');

  // hide / show Arabic
  await page.locator('[data-testid=cue-repeat]').nth(officeIdx).click();
  await waitFor(page, () => document.querySelector('[data-testid=sub-en]')?.textContent === 'And this is my office.');
  await page.uncheck('[data-testid=toggle-ar]');
  assert.equal(await page.locator('[data-testid=sub-ar]').count(), 0);
  assert.equal(await page.locator('.cue-ar').count(), 0);
  await page.check('[data-testid=toggle-ar]');
  assert.equal(await page.locator('.cue-ar').count(), sarah.cues.length);
  await page.uncheck('[data-testid=toggle-en]');
  assert.equal(await page.locator('[data-testid=sub-en]').count(), 0);
  await page.check('[data-testid=toggle-en]');
  log('Arabic and English subtitles can be hidden and shown');

  // pronunciation button pauses the video and reads the sentence
  await page.locator('[data-testid=cue-repeat]').nth(0).click();
  await waitFor(page, () => !document.querySelector('[data-testid=video]').paused);
  await page.locator('[data-testid=cue-say]').nth(0).click();
  assert.equal((await vstate(page)).paused, true);
  log('"hear the sentence" pauses the video and speaks the sentence (speech synthesis)');

  // highlighted keyword → meaning → notebook
  const kwCount = await page.locator('[data-testid=kw]').count();
  assert.ok(kwCount >= sarah.keywords.length, 'keywords highlighted in transcript');
  await page.locator('[data-testid=kw]', { hasText: /^name$/ }).first().click();
  await page.waitForSelector('[data-testid=kw-popup]');
  assert.match(await page.innerText('[data-testid=kw-popup]'), /اسم/);
  await page.click('[data-testid=kw-add]');
  await page.waitForSelector('[data-testid=kw-added]');
  await page.screenshot({ path: path.join(shots, '62-video-keyword.png') });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=kw-popup]', { state: 'detached' });
  log(`${kwCount} highlighted key words; tapping "name" shows its meaning and adds it to the word notebook`);

  // watch to the end → quiz unlocks
  await page.evaluate(() => { const v = document.querySelector('[data-testid=video]'); v.currentTime = v.duration - 1.2; v.play().catch(() => {}); });
  await page.waitForSelector('[data-testid=vq]', { timeout: 20_000 });
  assert.equal(await page.locator('[data-testid=vq]').count(), sarah.questions.length);
  // one wrong answer, then retry with all correct
  for (let i = 0; i < sarah.questions.length; i++) {
    const a = sarah.questions[i].answer;
    await page.locator('[data-testid=vq]').nth(i).locator('[data-testid=vq-option]').nth(i === 0 ? (a + 1) % 3 : a).click();
  }
  await page.click('[data-testid=vq-submit]');
  await page.waitForSelector('[data-testid=vq-result]');
  assert.match(await page.innerText('[data-testid=vq-result]'), new RegExp(`${sarah.questions.length - 1} من ${sarah.questions.length}`));
  await page.screenshot({ path: path.join(shots, '63-video-quiz.png'), fullPage: true });
  await page.click('[data-testid=vq-retry]');
  for (let i = 0; i < sarah.questions.length; i++) {
    await page.locator('[data-testid=vq]').nth(i).locator('[data-testid=vq-option]').nth(sarah.questions[i].answer).click();
  }
  await page.click('[data-testid=vq-submit]');
  await page.waitForSelector('[data-testid=vq-result]');
  assert.match(await page.innerText('[data-testid=vq-result]'), new RegExp(`${sarah.questions.length} من ${sarah.questions.length}`));
  log('watching to the end unlocks the quiz; server grades it (3/4, then 4/4 on retry)');

  await page.goto(`${BASE}/videos`);
  await page.waitForSelector('[data-testid=video-card][data-video=sarah] .vc-done');
  await page.goto(`${BASE}/words/notebook`);
  await page.waitForSelector('[data-testid=nb-row][data-word=name]');
  log('progress saved: Sarah marked complete; "name" is in the notebook');

  // English interface
  await page.goto(`${BASE}/videos/emma`);
  await page.click('[data-testid=lang-toggle]');
  await page.waitForSelector('text=Arabic subtitles');
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
  await page.screenshot({ path: path.join(shots, '64-video-en.png') });
  await page.click('[data-testid=lang-toggle]');
  log('player works in the English (LTR) interface too');
  await ctx.close();

  // ======================= Mobile =======================
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const mctx = await browser.newContext({ ...devices[device] });
    await useMediaCache(mctx);
    const m = await newUser(mctx, 'Mona', `v-${device.replace(/\W/g, '')}@test.com`);
    await m.goto(`${BASE}/videos`);
    await m.waitForSelector('[data-testid=video-card]');
    await noOverflow(m, 'videos list');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '70-mobile-videos.png'), fullPage: true });
    await m.locator('[data-testid=video-card][data-video=sarah]').tap();
    await m.waitForSelector('[data-testid=video]');
    await waitFor(m, () => document.querySelector('[data-testid=video]').readyState >= 1, null, 60_000);
    await m.locator('[data-testid=vp-bigplay]').tap();
    await waitFor(m, () => document.querySelector('[data-testid=video]').currentTime > 1.2, null, 60_000);
    await waitFor(m, () => !!document.querySelector('[data-testid=sub-ar]'));
    await noOverflow(m, 'player');
    const box = await m.locator('[data-testid=video]').boundingBox();
    assert.ok(box.width >= 380, `video uses the full phone width (${box.width}px)`);
    await m.locator('[data-testid="rate-0.75"]').tap();
    assert.equal((await vstate(m)).rate, 0.75);
    await m.locator('[data-testid=cue-repeat]').nth(officeIdx).tap();
    await waitFor(m, () => document.querySelector('[data-testid=sub-en]')?.textContent === 'And this is my office.');
    if (device === 'iPhone 13') await m.screenshot({ path: path.join(shots, '71-mobile-player.png') });
    await m.locator('[data-testid=toggle-ar]').tap();
    assert.equal(await m.locator('[data-testid=sub-ar]').count(), 0);
    log(`${device}: video plays full-width, subtitles + speed + repeat + hide Arabic work, no horizontal scroll`);
    await mctx.close();
  }

  assert.deepEqual(errors, [], 'no browser errors');
  log('no JavaScript errors in the browser');
  console.log(`\nVideo E2E: all checks passed (live from Wikimedia: ${served.live.size} requests, local copy of the same files: ${served.cache.size})`);
} catch (e) {
  console.error(`\nE2E FAILED after step: "${step}"\n`, e, '\n', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
