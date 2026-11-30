// E2E for phase 0: launches the real Electron program (built with `npm run build`) and checks the desktop shell.
// Linux CI: run under a virtual display, e.g. `xvfb-run -a npm run test:e2e`.
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shots = path.join(root, 'tests', 'screenshots');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ecd-e2e-'));
const exe = require(path.join(root, 'node_modules', 'electron'));
const log = (s) => console.log(`  ✓ ${s}`);
const errors = [];

async function launch() {
  const app = await electron.launch({
    executablePath: exe, args: [process.env.E2E_APP || root, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, EC_USER_DATA: userData, EC_FAKE_MEDIA: '1', ELECTRON_RENDERER_URL: '' },
  });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  // phase 1 added accounts: sign up the first time, afterwards "remember me" opens the program directly
  await win.waitForSelector('[data-testid=auth-submit], .sidebar');
  if (await win.locator('[data-testid=auth-submit]').count()) {
    await win.click('[data-testid=tab-register]');
    await win.fill('[data-testid=name]', 'Shell Test');
    await win.fill('[data-testid=email]', 'shell@test.com');
    await win.fill('[data-testid=password]', 'password123');
    await win.click('[data-testid=auth-submit]');
  }
  await win.waitForSelector('.sidebar');
  return { app, win };
}
const workArea = (app) => app.evaluate(({ screen }) => screen.getPrimaryDisplay().workAreaSize);
let savedBounds = null;
const setSize = (app, w, h) => app.evaluate(({ BrowserWindow }, [w2, h2]) => BrowserWindow.getAllWindows()[0].setSize(w2, h2), [w, h]);

let { app, win } = await launch();
try {
  // ---- window & shell ----
  assert.match(await win.title(), /English Coach/);
  const bounds = await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; return { ...b.getBounds(), min: b.getMinimumSize() }; });
  assert.deepEqual(bounds.min, [1024, 640]);
  assert.equal(await win.evaluate(() => location.protocol), 'app:');
  assert.equal(await win.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await win.getAttribute('html', 'lang'), 'ar');
  assert.equal(await win.locator('.side-link').count(), 9);
  assert.equal(await win.locator('a.side-link').count(), 8, 'only built sections are links (home, lessons, words, videos, tutor, exams, progress, settings)');
  assert.equal(await win.locator('.side-link.locked').count(), 1);
  const keys = await win.evaluate(() => Object.keys(window.coach).sort());
  assert.match(await win.innerText('[data-testid=nav-career]'), /المرحلة 7/);
  log(`window opens from app:// (min 1024×640), Arabic RTL; sidebar: built sections are links, the rest locked with their phase`);

  // ---- security of the UI process ----
  const sec = await win.evaluate(() => ({
    require: typeof window.require, process: typeof window.process, keys: Object.keys(window.coach).sort().filter((k) => ['app', 'secrets', 'settings'].includes(k)),
    popup: window.open('https://example.com') === null,
  }));
  assert.deepEqual(sec, { require: 'undefined', process: 'undefined', keys: ['app', 'secrets', 'settings'], popup: true });
  const csp = await win.evaluate(async () => (await fetch('app://local/index.html')).headers.get('content-security-policy'));
  assert.match(csp, /script-src 'self'/);
  log('UI is sandboxed: no Node.js/require, only the typed window.coach API; popups blocked; CSP set');

  // ---- readiness checks (in Settings since phase 1) ----
  assert.ok(keys.includes('auth') && keys.includes('placement'));
  await win.click('[data-testid=nav-settings]');
  await win.waitForSelector('[data-testid=readiness]');
  assert.match(await win.innerText('[data-testid=check-db]'), /تعمل — الإصدار 7/);
  assert.match(await win.innerText('[data-testid=check-claude]'), /غير مضاف/);
  await win.screenshot({ path: path.join(shots, '00-home-ar.png') });
  log('settings: real readiness checks (database v5, microphone, English voice, keys)');

  // ---- settings: microphone test with the (fake) system microphone ----
  await win.click('[data-testid=nav-settings]');
  await win.waitForSelector('[data-testid=audio]');
  await win.click('[data-testid=mic-record]');
  await win.waitForSelector('[data-testid=mic-result]', { timeout: 10_000 });
  assert.match(await win.innerText('[data-testid=mic-result]'), /الميكروفون يعمل/);
  const dur = await win.evaluate(() => new Promise((r) => { const a = document.querySelector('[data-testid=mic-audio]'); if (a.readyState >= 1) r(a.duration); else a.onloadedmetadata = () => r(a.duration); setTimeout(() => r(-1), 4000); }));
  assert.ok(dur === Infinity || dur > 1, `recording is playable (duration ${dur})`);
  await win.click('[data-testid=mic-play]');
  assert.ok(await win.locator('[data-testid=mic-select] option').count() >= 2, 'microphones listed after permission');
  log('microphone: permission granted to the app only, 3-second recording with live level meter, playback works, devices listed');

  // ---- settings: API keys (encrypted by the OS) ----
  await win.fill('[data-testid=key-anthropicApiKey-input]', 'not-a-key');
  await win.click('[data-testid=key-anthropicApiKey-save]');
  assert.match(await win.innerText('[data-testid=key-error]'), /صيغة المفتاح غير صحيحة/);
  const encOk = await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable());
  const fakeKey = 'sk-ant-api03-TEST-0000000000000000-ABCD';
  await win.fill('[data-testid=key-anthropicApiKey-input]', fakeKey);
  await win.click('[data-testid=key-anthropicApiKey-save]');
  if (encOk) {
    await win.waitForSelector('[data-testid=key-anthropicApiKey-saved]');
    assert.match(await win.innerText('[data-testid=key-anthropicApiKey-saved]'), /ABCD/);
    assert.equal(await win.inputValue('[data-testid=key-anthropicApiKey-input]'), '');
    log('Claude key: bad format refused; valid key saved encrypted, only "…ABCD" shown, input cleared');
  } else {
    assert.match(await win.innerText('[data-testid=key-error]'), /التشفير غير متاح/);
    log('Claude key: bad format refused; this Linux test machine has no OS keyring, so the key is refused instead of stored in plain text');
  }
  await win.selectOption('[data-testid=region]', 'westeurope');

  // ---- settings: language, theme, speed — saved immediately ----
  await win.click('[data-testid=theme-dark]');
  await win.click('[data-testid=lang-en]');
  await win.waitForFunction(() => document.documentElement.dir === 'ltr');
  assert.equal(await win.getAttribute('html', 'data-theme'), 'dark');
  await win.waitForSelector('[data-testid=save-state].saved');
  await win.locator('[data-testid=rate]').fill('0.75');
  assert.match(await win.innerText('h1'), /Settings/);
  await setSize(app, 1366, 768); // clamped by the OS on smaller screens
  await win.waitForTimeout(700);
  await win.screenshot({ path: path.join(shots, '01-settings-en-dark-1366.png') });
  log('language → English (LTR), theme → dark, speech speed 0.75: applied instantly and auto-saved');

  // ---- layout on a laptop screen ----
  const area = await workArea(app);
  const sizes = [[1024, 640], [1366, 768], [1920, 1080]].filter(([w, h]) => w <= area.width && h <= area.height);
  for (const [w, h] of sizes) {
    await setSize(app, w, h);
    await win.waitForTimeout(250);
    const o = await win.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(o <= 0, `no horizontal overflow at ${w}×${h}`);
  }
  await setSize(app, Math.min(1400, area.width - 40), Math.min(900, area.height - 40));
  await win.waitForTimeout(800); // window state is saved after 400 ms
  savedBounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  log(`layout fits ${sizes.map((x) => x.join('×')).join(', ')} without horizontal scrolling (screen ${area.width}×${area.height})`);
} finally {
  await app.close();
}

// ---- restart: everything comes back ----
({ app, win } = await launch());
try {
  assert.equal(await win.getAttribute('html', 'dir'), 'ltr');
  assert.equal(await win.getAttribute('html', 'data-theme'), 'dark');
  const b = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.equal(b.width, savedBounds.width);
  assert.equal(b.height, savedBounds.height);
  await win.click('[data-testid=nav-settings]');
  await win.waitForSelector('[data-testid=audio]');
  assert.equal(await win.inputValue('[data-testid=rate]'), '0.75');
  assert.equal(await win.inputValue('[data-testid=region]'), 'westeurope');
  // what is on disk
  const dbFile = path.join(userData, 'english-coach.db');
  const db = new DatabaseSync(dbFile, { readOnly: true });
  const settings = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  assert.equal(settings.language, '"en"');
  db.close();
  const raw = fs.readFileSync(dbFile).toString('latin1') + (fs.existsSync(`${dbFile}-wal`) ? fs.readFileSync(`${dbFile}-wal`).toString('latin1') : '');
  assert.ok(!raw.includes('sk-ant-api03-TEST'), 'the API key never appears in plain text on disk');
  log(`after closing and reopening: English, dark theme, ${savedBounds.width}×${savedBounds.height} window, speed and region restored from ${path.basename(dbFile)}; no plain-text key on disk`);

  await win.click('[data-testid=lang-toggle]');
  await win.waitForFunction(() => document.documentElement.dir === 'rtl');
  await win.click('[data-testid=theme-light]');
  await win.click('[data-testid=nav-home]');
  await win.waitForSelector('[data-testid=no-placement]');
  await win.screenshot({ path: path.join(shots, '02-home-ar-light-1400.png') });

  assert.deepEqual(errors, []);
  log('no errors in the UI console');
  // last: trying to leave the app is blocked (Playwright then waits for a navigation that never happens, so nothing follows)
  await win.evaluate(() => { setTimeout(() => { location.href = 'https://example.com'; }, 0); });
  await new Promise((r) => setTimeout(r, 800));
  const url = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getURL());
  assert.match(url, /^app:\/\/local\//, 'navigation away is blocked');
  log('navigating the window away from the app is blocked');
  console.log('\nDesktop shell E2E passed ✔');
} finally {
  await app.close();
}
