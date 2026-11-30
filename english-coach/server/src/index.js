import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, VAR_DIR } from './db.js';
import { createApp } from './app.js';
import { createTutorAI } from './tutor/ai.js';
import { createSpeech } from './tutor/speech.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Use JWT_SECRET if set (required in production); otherwise create one once and keep it in var/ so logins survive restarts. */
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(VAR_DIR, 'jwt-secret');
  fs.mkdirSync(VAR_DIR, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

const db = openDb();
const app = createApp({
  db,
  secret: loadSecret(),
  clientDist: path.resolve(__dirname, '..', '..', 'client', 'dist'),
  secureCookies: process.env.COOKIE_SECURE === 'true',
  trustProxy: process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true', // set on Render/Railway/behind nginx
  // For demos/tests only: e.g. 0.01 makes the 60-minute lesson last 36 seconds.
  timeScale: Number(process.env.LESSON_TIME_SCALE) > 0 ? Number(process.env.LESSON_TIME_SCALE) : 1,
  examsAlwaysOpen: process.env.EXAMS_ALWAYS_OPEN === '1', // demo only: take exams without waiting 7 / 30 days
  ai: createTutorAI(),                                            // ANTHROPIC_API_KEY, TUTOR_MODEL
  speech: createSpeech({ cacheDir: process.env.TTS_CACHE_DIR || path.join(VAR_DIR, 'tts-cache') }), // AZURE_SPEECH_KEY, AZURE_SPEECH_REGION
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`English Coach running on http://localhost:${port}`);
  if (!process.env.ANTHROPIC_API_KEY) console.log('  ⚠ ANTHROPIC_API_KEY not set: the AI voice tutor is disabled (see README).');
  if (!process.env.AZURE_SPEECH_KEY) console.log('  ⚠ AZURE_SPEECH_KEY not set: the tutor uses the browser\'s speech recognition and voice.');
});
