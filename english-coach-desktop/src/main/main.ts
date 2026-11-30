/**
 * Electron main process: the desktop program itself.
 *  - one window, sized for laptops/desktops, remembers its size and position
 *  - the UI is served from the app:// protocol (a secure origin: microphone works, strict CSP)
 *  - the UI is sandboxed with no Node.js access; it talks to the main process only through typed IPC (preload)
 *  - data is saved locally in SQLite under the user's app-data folder
 */
import { app, BrowserWindow, ipcMain, net, protocol, safeStorage, session, shell, Menu, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb, schemaVersion, type DB } from './db';
import { createStore, AppError, type Store } from './store';
import { createAccounts, localDate, type Accounts } from './account';
import { createDaily, type Daily } from './daily';
import { createVocab, type Vocab } from './vocab';
import { createVideos, type Videos } from './videos';
import { createTutor, type Tutor } from './tutor/tutor';
import { createExams, type Exams } from './exams/exams';
import { createCareer, type Career } from './career';
import { createCoach, DIFFICULTY, DIFF_TO_TUTOR_LEVEL, type Coach } from './coach';
import { currentLevel } from './data/curriculum';
import type { Level } from './data/placement';
import { createTutorAI } from './tutor/ai';
import { createSpeech } from './tutor/speech';
import { CH, type AppInfo, type Result } from '../shared/api';

// Tests can isolate their data folder; must happen before 'ready'.
if (process.env.EC_USER_DATA) app.setPath('userData', process.env.EC_USER_DATA);
if (process.env.EC_FAKE_MEDIA === '1') {
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
}
app.setAppUserModelId('com.englishcoach.desktop'); // Windows: taskbar grouping + notifications

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const DEV_URL = process.env.ELECTRON_RENDERER_URL;
const APP_ORIGIN = 'app://local';
/** Strict content policy for the packaged UI (no remote scripts; media only from Wikimedia for phase 4). */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://upload.wikimedia.org; media-src 'self' blob: https://upload.wikimedia.org; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

let db: DB;
let store: Store;
let accounts: Accounts;
let daily: Daily;
let vocab: Vocab;
let videos: Videos;
let tutor: Tutor;
let exams: Exams;
let career: Career;
let coach: Coach;
let currentUserId: number | null = null;
let win: BrowserWindow | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}

function start() {
  db = openDb(path.join(app.getPath('userData'), 'english-coach.db'));
  store = createStore(db, safeStorage);
  // Tests only (never in the installed program): speed up lesson timers / move the clock forward by N days.
  const testMode = !app.isPackaged;
  const timeScale = testMode && Number(process.env.EC_LESSON_TIME_SCALE) > 0 ? Number(process.env.EC_LESSON_TIME_SCALE) : 1;
  const offsetMs = testMode && process.env.EC_CLOCK_OFFSET_DAYS ? Number(process.env.EC_CLOCK_OFFSET_DAYS) * 86_400_000 : 0;
  const now = () => Date.now() + offsetMs;
  accounts = createAccounts(db, { now: () => new Date(now()) });
  vocab = createVocab(db, { today: () => localDate(new Date(now())), getWordsCap: (u) => coach.wordsCap(u) });
  videos = createVideos(db, { today: () => localDate(new Date(now())), addWord: (u, w) => vocab.addWord(u, w), inNotebook: (u, w) => vocab.inNotebook(u, w), getLevel: (u) => { const d = coach.difficulty(u); return d == null ? null : DIFFICULTY[d]; } });
  // AI + speech clients are rebuilt only when a key / model / region changes (keys are read from the encrypted store).
  // Tests may point them at local stand-ins (never in the installed program).
  const aiBase = testMode ? process.env.EC_ANTHROPIC_BASE_URL : undefined;
  let aiCache: { sig: string; ai: ReturnType<typeof createTutorAI> } | null = null;
  const getAI = () => {
    const key = store.readSecret('anthropicApiKey') ?? (testMode ? process.env.EC_ANTHROPIC_API_KEY ?? null : null);
    const model = store.getSettings().tutorModel;
    const sig = `${key}|${model}`;
    if (!aiCache || aiCache.sig !== sig) aiCache = { sig, ai: createTutorAI({ apiKey: key, model, baseURL: aiBase }) };
    return aiCache.ai;
  };
  let spCache: { sig: string; sp: ReturnType<typeof createSpeech> } | null = null;
  const getSpeech = () => {
    const key = store.readSecret('azureSpeechKey') ?? (testMode ? process.env.EC_AZURE_SPEECH_KEY ?? null : null);
    const region = store.azureRegion();
    const sig = `${key}|${region}`;
    if (!spCache || spCache.sig !== sig) {
      spCache = { sig, sp: createSpeech({ key, region, cacheDir: path.join(app.getPath('userData'), 'tts-cache'),
        sttUrl: testMode ? process.env.EC_AZURE_STT_URL : undefined, ttsUrl: testMode ? process.env.EC_AZURE_TTS_URL : undefined }) };
    }
    return spCache.sp;
  };
  tutor = createTutor(db, {
    now, today: () => localDate(new Date(now())), getAI, getSpeech,
    addWord: (u, w) => vocab.addWord(u, w, 'tutor'),
    getLevel: (u) => {
      // the tutor speaks at the learner's level: placement raised by monthly-exam promotions and by the smart coach
      const p = db.prepare('SELECT level, current_stage_index FROM learning_paths WHERE user_id = ?').get(u) as { level: Level; current_stage_index: number } | undefined;
      if (!p) return null;
      const order = ['pre_a1', 'a1', 'a2', 'b1', 'b2'];
      const own = currentLevel(p.level, p.current_stage_index);
      const d = coach.difficulty(u);
      const coached = d == null ? own : DIFF_TO_TUTOR_LEVEL[d];
      return order.indexOf(coached) > order.indexOf(own) ? coached : own;
    },
    addStudyMinutes: (u, d, m) => db.prepare(`INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET minutes = minutes + excluded.minutes`).run(u, d, m),
  });
  exams = createExams(db, { today: () => localDate(new Date(now())), getSpeech });
  career = createCareer(db, {
    today: () => localDate(new Date(now())), getAI, speechMode: () => (getSpeech().enabled ? 'azure' : 'local'),
    addWord: (u, w) => vocab.addWord(u, w, 'career'), states: (u, ids) => vocab.states(u, ids),
  });
  daily = createDaily(db, {
    onReviewAnswers: (u, pairs) => pairs.forEach(([en, ok]) => vocab.recordByEn(u, en, ok)),
    now, today: () => localDate(new Date(now())), timeScale,
    hasPath: (u) => accounts.hasPath(u),
    onLessonComplete: (u, d, today, minutes, words) => accounts.recordLesson(u, d, today, minutes, words),
  });
  coach = createCoach(db, {
    today: () => localDate(new Date(now())), dailySummary: (u) => daily.summary(u), examSummary: (u) => exams.summary(u),
    careerNext: (u) => career.summary(u).next,
  });
  currentUserId = accounts.resumeFromToken(store.kv.get('session')); // "remember me" from last time
  serveRenderer();
  lockDownSessions();
  registerIpc();
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  createWindow();
}

/** app://local/<path> → files of the built UI; unknown paths fall back to index.html (client-side routes). */
function serveRenderer() {
  protocol.handle('app', async (req) => {
    const { host, pathname } = new URL(req.url);
    if (host !== 'local') return new Response('not found', { status: 404 });
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(RENDERER_DIR, rel));
    const inside = file.startsWith(RENDERER_DIR + path.sep);
    const target = inside && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(RENDERER_DIR, 'index.html');
    const res = await net.fetch(pathToFileURL(target).toString());
    const headers = new Headers(res.headers);
    if (target.endsWith('.html')) headers.set('Content-Security-Policy', CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(res.body, { status: res.status, headers });
  });
}

function lockDownSessions() {
  const ses = session.defaultSession;
  const trusted = (url: string) => url.startsWith(`${APP_ORIGIN}/`) || (DEV_URL ? url.startsWith(DEV_URL) : false);
  // Only the microphone is ever granted, and only to our own UI.
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const media = permission === 'media' && (!('mediaTypes' in details) || (details.mediaTypes ?? []).every((t) => t === 'audio'));
    cb(media && trusted(wc.getURL()));
  });
  ses.setPermissionCheckHandler((wc, permission) => permission === 'media' && Boolean(wc && trusted(wc.getURL())));
}

function createWindow() {
  const saved = store.getWindowState();
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(saved?.width ?? 1280, area.width);
  const height = Math.min(saved?.height ?? 820, area.height);
  win = new BrowserWindow({
    width, height, x: saved?.x, y: saved?.y, minWidth: 1024, minHeight: 640,
    title: 'English Coach — مدرب الإنجليزي', backgroundColor: '#f4f6fb', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false,
    },
  });
  if (saved?.maximized) win.maximize();
  win.once('ready-to-show', () => win?.show());

  // Never navigate away from the app or open new windows; https links open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(APP_ORIGIN) && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault(); });

  // Remember size/position (saved when it changes, so it survives crashes too).
  let t: NodeJS.Timeout | undefined;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!win || win.isDestroyed() || win.isMinimized()) return;
      const b = win.getNormalBounds();
      store.setWindowState({ ...b, maximized: win.isMaximized() });
    }, 400);
  };
  win.on('resize', save); win.on('move', save); win.on('maximize', save); win.on('unmaximize', save);
  win.on('closed', () => { win = null; });

  if (DEV_URL) win.loadURL(DEV_URL); else win.loadURL(`${APP_ORIGIN}/index.html`);
}

// ---------------- IPC ----------------
function handle<T>(channel: string, fn: (...args: unknown[]) => T | Promise<T>) {
  ipcMain.handle(channel, async (e, ...args): Promise<Result<T>> => {
    // only our own UI may call the main process
    const url = e.senderFrame?.url ?? '';
    if (!url.startsWith(APP_ORIGIN) && !(DEV_URL && url.startsWith(DEV_URL))) return { ok: false, error: 'forbidden' };
    try { return { ok: true, data: await fn(...args) }; } catch (err) {
      if (err instanceof AppError) return { ok: false, error: err.code };
      console.error(err);
      return { ok: false, error: 'internal_error' };
    }
  });
}

function registerIpc() {
  handle(CH.appInfo, (): AppInfo => {
    const dbFile = path.join(app.getPath('userData'), 'english-coach.db');
    return {
      name: app.getName(), version: app.getVersion(), electron: process.versions.electron, node: process.versions.node, chrome: process.versions.chrome,
      platform: process.platform, arch: process.arch, dataDir: app.getPath('userData'), dbFile,
      dbSizeBytes: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0, schemaVersion: schemaVersion(db), isPackaged: app.isPackaged,
    };
  });
  handle(CH.openDataFolder, async () => { const err = await shell.openPath(app.getPath('userData')); if (err) throw new AppError('open_failed'); return true as const; });
  handle(CH.openExternal, async (url) => {
    if (typeof url !== 'string' || !/^https:\/\/[^\s]+$/.test(url)) throw new AppError('invalid_url');
    await shell.openExternal(url);
    return true as const;
  });
  handle(CH.settingsGet, () => store.getSettings());
  handle(CH.settingsSet, (patch) => store.setSettings(patch));
  handle(CH.secretsStatus, () => store.secretsStatus());
  handle(CH.secretsSet, (name, value) => store.setSecret(name, value));
  handle(CH.secretsClear, (name) => store.clearSecret(name));
  handle(CH.secretsRegion, (region) => store.setAzureRegion(region));

  // ---------- phase 1: accounts ----------
  const me = () => { if (currentUserId == null) throw new AppError('unauthorized'); return currentUserId; };
  const signIn = (out: { session: unknown; userId: number }, remember: unknown) => {
    accounts.forgetToken(store.kv.get('session'));
    store.kv.del('session');
    currentUserId = out.userId;
    if (remember === true) store.kv.set('session', accounts.createRememberToken(out.userId));
    return out.session;
  };
  handle(CH.authCurrent, () => (currentUserId == null ? null : accounts.session(currentUserId)));
  handle(CH.authRegister, (input) => signIn(accounts.register(input), (input as { remember?: unknown })?.remember));
  handle(CH.authLogin, (input) => signIn(accounts.login(input), (input as { remember?: unknown })?.remember));
  handle(CH.authLogout, () => { if (currentUserId != null) daily.pauseAll(currentUserId); accounts.forgetToken(store.kv.get('session')); store.kv.del('session'); currentUserId = null; return true as const; });
  handle(CH.authPassword, (cur, next) => {
    accounts.changePassword(me(), cur, next);
    if (store.kv.get('session')) store.kv.set('session', accounts.createRememberToken(me())); // keep this computer remembered
    return true as const;
  });
  handle(CH.authDelete, (password) => { accounts.deleteAccount(me(), password); store.kv.del('session'); currentUserId = null; return true as const; });
  handle(CH.profileUpdate, (patch) => accounts.updateProfile(me(), patch));
  handle(CH.placementBank, () => { me(); return accounts.bank(); });
  handle(CH.placementDraft, () => accounts.getDraft(me()));
  handle(CH.placementSaveDraft, (d) => { accounts.saveDraft(me(), d); return true as const; });
  handle(CH.placementSubmit, (answers) => accounts.submitPlacement(me(), answers));
  handle(CH.placementResult, () => accounts.placementResult(me()));
  handle(CH.homeGet, () => {
    const u = me();
    const w = accounts.hasPath(u) ? vocab.summary(u) : null;
    return accounts.home(u, daily.summary(u), videos.summary(u), w && { learned: w.learned, dueToday: w.dueToday, forgotten: w.forgotten, mastered: w.mastered, todaySet: w.todaySet }, tutor.summary(u), exams.summary(u), coach.plan(u), career.summary(u));
  });
  // ---------- phase 7: professional English + smart coach ----------
  handle(CH.careerOverview, () => career.overview(me()));
  handle(CH.careerSetTrack, (id) => career.setTrack(me(), id));
  handle(CH.careerTrack, (id) => career.track(me(), id));
  handle(CH.careerSaveWords, (id, wordId) => career.saveWords(me(), id, wordId));
  handle(CH.careerTrackQuiz, (id, answers) => career.trackQuiz(me(), id, answers));
  handle(CH.careerUnit, (id) => career.unit(me(), id));
  handle(CH.careerUnitQuiz, (id, answers) => career.unitQuiz(me(), id, answers));
  handle(CH.careerWrite, (taskId, text) => career.write(me(), taskId, text));
  handle(CH.coachPlan, () => coach.plan(me()));
  // ---------- phase 6: exams, personalised reviews, level & progress ----------
  handle(CH.examsOverview, () => exams.overview(me()));
  handle(CH.examsStart, (type) => exams.start(me(), type));
  handle(CH.examsGet, (id) => exams.get(me(), id));
  handle(CH.examsAnswer, (id, idx, a) => exams.answer(me(), id, idx, a));
  handle(CH.examsSpeak, (id, idx, wav) => exams.speak(me(), id, idx, wav));
  handle(CH.examsSubmit, (id) => exams.submit(me(), id));
  handle(CH.examsReview, (id) => exams.review(me(), id));
  handle(CH.examsReviewAnswer, (id, idx, a) => exams.reviewAnswer(me(), id, idx, a));
  handle(CH.examsReviewSpeak, (id, idx, wav) => exams.reviewSpeak(me(), id, idx, wav));
  handle(CH.examsReviewFinish, (id) => exams.reviewFinish(me(), id));
  handle(CH.examsProgress, () => exams.progress(me()));
  // ---------- phase 5: AI voice tutor ----------
  handle(CH.tutorStatus, () => tutor.status(me()));
  handle(CH.tutorStart, (sc) => tutor.start(me(), sc));
  handle(CH.tutorOpen, (id) => tutor.open(me(), id));
  handle(CH.tutorBeat, (id) => tutor.heartbeat(me(), id));
  handle(CH.tutorTurn, (id, input) => tutor.turn(me(), id, input));
  handle(CH.tutorEnd, (id) => tutor.end(me(), id));
  handle(CH.tutorSaveWords, (id) => tutor.saveWords(me(), id));
  handle(CH.tutorRecognize, (wav, ref) => { me(); return tutor.recognize(wav, ref); });
  handle(CH.tutorTts, (text, slow) => { me(); return tutor.tts(text, slow); });
  // ---------- phase 4: videos ----------
  handle(CH.videosLibrary, () => videos.library(me()));
  handle(CH.videosDetail, (id) => videos.detail(me(), id));
  handle(CH.videosWatched, (id) => videos.watched(me(), id));
  handle(CH.videosQuiz, (id, a) => videos.quiz(me(), id, a));
  handle(CH.videosKeyword, (id, en) => videos.keyword(me(), id, en));
  // ---------- phase 3: vocabulary ----------
  handle(CH.wordsSummary, () => vocab.summary(me()));
  handle(CH.wordsPerDay, (n) => vocab.setWordsPerDay(me(), n));
  handle(CH.wordsToday, () => vocab.todaySet(me()));
  handle(CH.wordsQuiz, (id) => vocab.quiz(me(), id));
  handle(CH.wordsSubmit, (id, a) => vocab.submitQuiz(me(), id, a));
  handle(CH.wordsReview, () => vocab.review(me()));
  handle(CH.wordsAnswer, (qid, a) => vocab.answerReview(me(), qid, a));
  handle(CH.wordsNotebook, (f) => vocab.notebook(me(), f));
  handle(CH.wordsWord, (id) => vocab.word(me(), id));
  handle(CH.wordsFavorite, (id, on) => vocab.favorite(me(), id, on));
  handle(CH.wordsGetDraft, (k) => vocab.getDraft(me(), k));
  handle(CH.wordsSaveDraft, (k, d) => { vocab.saveDraft(me(), k, d); return true as const; });
  // ---------- phase 2: daily lessons ----------
  const dayNo = (d: unknown) => { if (!Number.isInteger(d)) throw new AppError('day_not_found'); return d as number; };
  handle(CH.lessonsOverview, () => daily.overview(me()));
  handle(CH.lessonsOpen, (d) => daily.open(me(), dayNo(d)));
  handle(CH.lessonsStart, (d, k) => daily.start(me(), dayNo(d), k));
  handle(CH.lessonsPause, (d, k) => daily.pause(me(), dayNo(d), k));
  handle(CH.lessonsHeartbeat, (d) => daily.heartbeat(me(), dayNo(d)));
  handle(CH.lessonsTask, (d, k, r) => daily.task(me(), dayNo(d), k, r));
  handle(CH.lessonsDraft, (d, k, data) => { daily.saveDraft(me(), dayNo(d), k, data); return true as const; });
  handle(CH.lessonsComplete, (d) => daily.complete(me(), dayNo(d)));
}

app.on('before-quit', () => {
  try { if (currentUserId != null) daily?.pauseAll(currentUserId); } catch { /* ignore */ } // closing the program pauses the lesson timer
  try { db?.close(); } catch { /* already closed */ }
});
