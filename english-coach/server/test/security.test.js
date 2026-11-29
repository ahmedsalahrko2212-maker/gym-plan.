import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

let server, base, db;
before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db, secret: 'secret-for-tests' });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function client(extra = {}) {
  let cookie = '';
  const api = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => ({})), headers: res.headers, setCookie: set };
  };
  api.cookie = () => cookie;
  api.setCookie = (c) => { cookie = c; };
  return api;
}

test('every data route needs a login; secure headers; cookie flags; passwords hashed', async () => {
  const anon = client();
  for (const [m, u] of [['GET', '/api/dashboard'], ['GET', '/api/profile'], ['GET', '/api/words/notebook'], ['GET', '/api/videos'], ['GET', '/api/tutor/status'],
    ['GET', '/api/exams'], ['GET', '/api/career'], ['GET', '/api/coach'], ['POST', '/api/career/writing'], ['POST', '/api/words/sets/today'], ['GET', '/api/speech/tts?text=hi']]) {
    assert.equal((await anon(m, u, m === 'POST' ? {} : undefined)).status, 401, `${m} ${u}`);
  }
  const api = client();
  const r = await api('POST', '/api/auth/register', { name: 'Sara', email: 'sec@t.io', password: 'password1' });
  assert.equal(r.status, 201);
  assert.match(r.setCookie, /HttpOnly/i);
  assert.match(r.setCookie, /SameSite=Lax/i);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-powered-by'), null);
  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('sec@t.io');
  assert.match(row.password_hash, /^\$2[aby]\$10\$/);
  assert.ok(!JSON.stringify(r.body).includes('password'), 'hash never leaves the server');
  // forged / wrong-algorithm tokens are rejected
  const forged = client();
  forged.setCookie(`ec_token=${jwt.sign({ sub: 1, v: 0 }, 'not-the-secret')}`);
  assert.equal((await forged('GET', '/api/dashboard')).status, 401);
  const none = client();
  none.setCookie(`ec_token=${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":1}').toString('base64url')}.`);
  assert.equal((await none('GET', '/api/dashboard')).status, 401);
});

test('cross-site writes are refused (CSRF), same-site writes work', async () => {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Omar', email: 'csrf@t.io', password: 'password1' });
  const host = new URL(base).host;
  assert.equal((await api('PUT', '/api/profile', { goal: 'work' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await api('PUT', '/api/profile', { goal: 'work' }, { origin: `http://${host}` })).status, 200);
  assert.equal((await api('GET', '/api/profile', undefined, { origin: 'https://evil.example' })).status, 200, 'reads are not blocked');
});

test('login is rate-limited against password guessing', async () => {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Ali', email: 'rate@t.io', password: 'password1' });
  const guess = client();
  for (let i = 0; i < 8; i++) assert.equal((await guess('POST', '/api/auth/login', { email: 'rate@t.io', password: `wrong${i}` })).status, 401);
  const blocked = await guess('POST', '/api/auth/login', { email: 'rate@t.io', password: 'password1' });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error, 'too_many_attempts');
  // other accounts from the same IP still work
  await client()('POST', '/api/auth/register', { name: 'Mona', email: 'other@t.io', password: 'password1' });
  assert.equal((await client()('POST', '/api/auth/login', { email: 'other@t.io', password: 'password1' })).status, 200);
});

test('same account on two devices sees the same data; password change logs out other devices; delete removes everything', async () => {
  const phone = client();
  await phone('POST', '/api/auth/register', { name: 'Huda', email: 'sync@t.io', password: 'password1' });
  await phone('POST', '/api/placement/submit', { answers: {} });
  const laptop = client();
  assert.equal((await laptop('POST', '/api/auth/login', { email: 'SYNC@t.io ', password: 'password1' })).status, 200);
  const today = new Date().toISOString().slice(0, 10);
  // progress made on the phone…
  await phone('POST', '/api/words/sets/today', { today });
  await phone('PUT', '/api/career/track', { track: 'health' });
  await phone('POST', '/api/career/tracks/health/words', { wordId: 'patient', today });
  // …is on the laptop
  const nb = (await laptop('GET', `/api/words/notebook?today=${today}&topic=work`)).body;
  assert.deepEqual(nb.words.map((w) => w.id), ['patient']);
  assert.equal((await laptop('GET', '/api/career')).body.current, 'health');
  assert.equal((await laptop('POST', '/api/words/sets/today', { today })).status, 200, 'the same set continues, no duplicate');

  // password change: wrong current refused; then the other device is logged out, this one stays in
  assert.equal((await phone('POST', '/api/auth/password', { current: 'nope', next: 'newpassword1' })).body.error, 'wrong_password');
  assert.equal((await phone('POST', '/api/auth/password', { current: 'password1', next: 'short' })).body.error, 'weak_password');
  assert.equal((await phone('POST', '/api/auth/password', { current: 'password1', next: 'newpassword1' })).status, 200);
  assert.equal((await phone('GET', '/api/dashboard')).status, 200);
  assert.equal((await laptop('GET', '/api/dashboard')).status, 401);
  assert.equal((await laptop('POST', '/api/auth/login', { email: 'sync@t.io', password: 'newpassword1' })).status, 200);

  // delete account (needs password) removes all rows
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('sync@t.io').id;
  assert.equal((await phone('POST', '/api/auth/delete-account', { password: 'password1' })).status, 401);
  assert.equal((await phone('POST', '/api/auth/delete-account', { password: 'newpassword1' })).status, 200);
  for (const tbl of ['users', 'profiles', 'learning_paths', 'user_words', 'word_sets', 'career_progress', 'coach_state']) {
    const col = tbl === 'users' ? 'id' : 'user_id';
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${tbl} WHERE ${col} = ?`).get(uid).n, 0, tbl);
  }
  assert.equal((await laptop('GET', '/api/dashboard')).status, 401);
});

test('bad input never crashes the server', async () => {
  const api = client();
  await api('POST', '/api/auth/register', { name: 'Test', email: 'fuzz@t.io', password: 'password1' });
  const res = await fetch(`${base}/api/profile`, { method: 'PUT', headers: { 'content-type': 'application/json', cookie: api.cookie() }, body: '{bad json' });
  assert.equal(res.status, 400);
  for (const [m, u, b] of [['PUT', '/api/profile', { dailyMinutes: 'x' }], ['PUT', '/api/profile', { field: 'x'.repeat(500) }], ['POST', '/api/career/units/nope/quiz', { answers: [] }],
    ['GET', '/api/career/tracks/..%2f..', undefined], ['POST', '/api/career/writing', { taskId: 'day-off', text: 123 }], ['POST', '/api/words/review', { qid: '~~~', answer: 'x' }],
    ['GET', '/api/exams/abc', undefined], ['GET', '/api/tutor/sessions/999999', undefined], ['POST', '/api/auth/login', { email: ['x'], password: { a: 1 } }]]) {
    const r = await api(m, u, b);
    assert.ok(r.status >= 400 && r.status < 500, `${m} ${u} → ${r.status}`);
  }
});
