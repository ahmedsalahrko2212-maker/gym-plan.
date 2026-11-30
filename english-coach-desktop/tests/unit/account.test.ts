import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../../src/main/db';
import { createAccounts, dailyPlan, hashPassword, verifyPassword, localDate } from '../../src/main/account';
import { QUESTIONS } from '../../src/main/data/placement';

const fresh = () => { const db = openDb(':memory:'); return { db, acc: createAccounts(db) }; };
const allCorrect = () => Object.fromEntries(QUESTIONS.map((q) => [q.id, q.answer]));

test('passwords: scrypt with salt, verified in constant time, never stored in plain text', () => {
  const h = hashPassword('password123');
  assert.match(h, /^scrypt\$16384\$8\$1\$/);
  assert.notEqual(h, hashPassword('password123'), 'random salt');
  assert.ok(verifyPassword('password123', h));
  assert.ok(!verifyPassword('password124', h));
});

test('register + login: validation, duplicate email, case-insensitive email, lockout after 8 wrong passwords', () => {
  const { db, acc } = fresh();
  assert.throws(() => acc.register({ name: 'A', email: 'a@b.co', password: 'password1' }), /invalid_name/);
  assert.throws(() => acc.register({ name: 'Ahmed', email: 'nope', password: 'password1' }), /invalid_email/);
  assert.throws(() => acc.register({ name: 'Ahmed', email: 'a@b.co', password: 'short' }), /weak_password/);
  const r = acc.register({ name: '  Ahmed Salah ', email: ' Ahmed@Test.com ', password: 'password1' });
  assert.equal(r.session.user.name, 'Ahmed Salah');
  assert.equal(r.session.user.email, 'ahmed@test.com');
  assert.equal(r.session.hasPlacement, false);
  assert.deepEqual(r.session.profile, { goal: 'fluent_speaking', dailyMinutes: 60, field: '', selfLevel: 'absolute_beginner' });
  assert.throws(() => acc.register({ name: 'Other', email: 'AHMED@test.com', password: 'password1' }), /email_taken/);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM users').all()).includes('password1'));
  assert.equal(acc.login({ email: 'AHMED@TEST.COM', password: 'password1' }).userId, r.userId);
  for (let i = 0; i < 8; i++) assert.throws(() => acc.login({ email: 'ahmed@test.com', password: `wrong${i}` }), /invalid_credentials/);
  assert.throws(() => acc.login({ email: 'ahmed@test.com', password: 'password1' }), /too_many_attempts/);
});

test('remember-me tokens: only a hash is stored, resume works, forget and password change revoke them', () => {
  const { db, acc } = fresh();
  const { userId } = acc.register({ name: 'Sara', email: 's@t.io', password: 'password1' });
  const token = acc.createRememberToken(userId);
  assert.equal(token.length, 64);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM sessions').all()).includes(token));
  assert.equal(acc.resumeFromToken(token), userId);
  assert.equal(acc.resumeFromToken('x'.repeat(64)), null);
  acc.forgetToken(token);
  assert.equal(acc.resumeFromToken(token), null);
  const t2 = acc.createRememberToken(userId);
  assert.throws(() => acc.changePassword(userId, 'nope', 'newpassword1'), /wrong_password/);
  acc.changePassword(userId, 'password1', 'newpassword1');
  assert.equal(acc.resumeFromToken(t2), null, 'password change signs out remembered logins');
  assert.equal(acc.login({ email: 's@t.io', password: 'newpassword1' }).userId, userId);
});

test('profile: validated updates, auto-saved values come back', () => {
  const { acc } = fresh();
  const { userId } = acc.register({ name: 'Omar', email: 'o@t.io', password: 'password1' });
  const s = acc.updateProfile(userId, { name: 'Omar Ali', goal: 'work', dailyMinutes: 30, field: ' Sales ', selfLevel: 'beginner' });
  assert.equal(s.user.name, 'Omar Ali');
  assert.deepEqual(s.profile, { goal: 'work', dailyMinutes: 30, field: 'Sales', selfLevel: 'beginner' });
  for (const bad of [{ goal: 'fly' }, { dailyMinutes: 5 }, { dailyMinutes: 30.5 }, { selfLevel: 'pro' }, { admin: 1 }, { name: 'x' }]) {
    assert.throws(() => acc.updateProfile(userId, bad), /invalid_/, JSON.stringify(bad));
  }
});

test('placement: draft saved after every answer, grading, learning path, retake, draft cleared', () => {
  const { acc } = fresh();
  const { userId } = acc.register({ name: 'Huda', email: 'h@t.io', password: 'password1' });
  assert.equal(acc.bank().questions.length, QUESTIONS.length);
  assert.ok(acc.bank().questions.every((q) => !('answer' in q)), 'answers never reach the UI');
  assert.equal(acc.getDraft(userId), null);
  acc.saveDraft(userId, { answers: { l1: 1, l2: -1 }, idx: 2 });
  assert.deepEqual(acc.getDraft(userId), { answers: { l1: 1, l2: -1 }, idx: 2, total: QUESTIONS.length });
  assert.throws(() => acc.saveDraft(userId, { answers: { hack: 1 }, idx: 0 }), /invalid_answers/);
  assert.throws(() => acc.saveDraft(userId, { answers: { l1: 9 }, idx: 0 }), /invalid_answers/);

  // nothing known → absolute beginner, stage 0
  const r1 = acc.submitPlacement(userId, {});
  assert.equal(r1.result.level, 'pre_a1');
  assert.equal(r1.path.currentStageIndex, 0);
  assert.equal(acc.getDraft(userId), null);
  assert.equal(acc.session(userId).hasPlacement, true);
  // everything right → B2, earlier stages skipped
  const r2 = acc.submitPlacement(userId, allCorrect());
  assert.equal(r2.result.level, 'b2');
  assert.equal(r2.result.score, QUESTIONS.length);
  assert.equal(r2.path.currentStageIndex, 5);
  assert.equal(r2.path.stages.filter((s) => s.status === 'skipped').length, 5);
  assert.equal(acc.placementResult(userId).result!.level, 'b2');
});

test('home: plan follows daily time, streak from study days, data separated per user', () => {
  const { db, acc } = fresh();
  const a = acc.register({ name: 'Ali', email: 'a@t.io', password: 'password1' }).userId;
  const b = acc.register({ name: 'Mona', email: 'm@t.io', password: 'password1' }).userId;
  assert.equal(acc.home(a).plan, null, 'no plan before the placement test');
  acc.submitPlacement(a, {});
  acc.updateProfile(a, { dailyMinutes: 30 });
  const h = acc.home(a);
  assert.equal(h.plan!.items.length, 6);
  assert.ok(h.plan!.totalMinutes >= 30 && h.plan!.totalMinutes <= 40);
  assert.ok(h.plan!.items.every((i) => i.available && i.phase === 2), 'lessons exist since phase 2');
  assert.equal(dailyPlan(60).totalMinutes, 60);
  // streak: today and the 2 days before
  const today = localDate();
  const d = (n: number) => { const x = new Date(); x.setDate(x.getDate() - n); return localDate(x); };
  for (const day of [today, d(1), d(2), d(5)]) db.prepare('INSERT INTO study_days (user_id, study_date, minutes) VALUES (?, ?, 60)').run(a, day);
  assert.deepEqual(acc.home(a).stats, { wordsLearned: 0, streak: 3, totalDays: 4, studiedToday: true });
  // other user unaffected
  assert.equal(acc.home(b).path, null);
  assert.equal(acc.home(b).stats.totalDays, 0);
  // delete account removes everything
  assert.throws(() => acc.deleteAccount(a, 'nope'), /wrong_password/);
  acc.deleteAccount(a, 'password1');
  for (const tbl of ['profiles', 'placement_results', 'learning_paths', 'study_days', 'sessions']) {
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ${tbl} WHERE user_id = ?`).get(a) as { n: number }).n, 0, tbl);
  }
  assert.equal(acc.home(b).user.name, 'Mona');
});
