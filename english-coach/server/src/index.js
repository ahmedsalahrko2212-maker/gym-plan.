import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, VAR_DIR } from './db.js';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Use JWT_SECRET if set; otherwise create one once and keep it in var/ so logins survive restarts. */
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
  // For demos/tests only: e.g. 0.01 makes the 60-minute lesson last 36 seconds.
  timeScale: Number(process.env.LESSON_TIME_SCALE) > 0 ? Number(process.env.LESSON_TIME_SCALE) : 1,
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`English Coach running on http://localhost:${port}`));
