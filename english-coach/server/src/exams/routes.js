/**
 * Phase 6 — weekly (every 7 days) and monthly (every 30 days) exams, reports, personalised reviews,
 * and stage promotion: the learner moves to the next stage only by passing the monthly exam.
 */
import express from 'express';
import { STAGES, LEVEL_INFO } from '../data/curriculum.js';
import { WORD_BY_ID } from '../data/wordBank.js';
import { buildExam, buildReview, publicItem, similarity, SKILLS } from './builder.js';
import { RECOMMENDATIONS } from './recommendations.js';

export const PASS_OVERALL = 70;   // exam passed when overall ≥ 70 % …
export const PASS_SKILL = 60;     // … and every assessed skill ≥ 60 %
export const REVIEW_PASS = 80;    // a personalised review is done at ≥ 80 %
const PERIOD = { weekly: 7, monthly: 30 };

function addDays(date, n) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000); }
const j = (s, d = null) => (s ? JSON.parse(s) : d);
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export function registerExams(app, { db, auth, HttpError, localDate, speech, alwaysOpen = false, markWordsDue }) {
  const q = {
    path: db.prepare('SELECT * FROM learning_paths WHERE user_id = ?'),
    name: db.prepare('SELECT name FROM users WHERE id = ?'),
    words: db.prepare('SELECT word_id AS id, wrong_count AS wrong, added_date AS added FROM user_words WHERE user_id = ? ORDER BY added_date DESC'),
    days: db.prepare("SELECT day_no FROM daily_sessions WHERE user_id = ? AND status = 'completed' ORDER BY day_no"),
    videos: db.prepare('SELECT video_id, watched_date, best_score, quiz_total, quiz_date FROM video_progress WHERE user_id = ? AND watched = 1'),
    exams: db.prepare('SELECT * FROM exams WHERE user_id = ? ORDER BY id'),
    exam: db.prepare('SELECT * FROM exams WHERE id = ? AND user_id = ?'),
    insert: db.prepare(`INSERT INTO exams (user_id, type, created_date, stage_index, items, answers, retake_of) VALUES (?, ?, ?, ?, ?, '{}', ?)`),
    saveAnswers: db.prepare('UPDATE exams SET answers = ? WHERE id = ?'),
    finish: db.prepare("UPDATE exams SET status = 'completed', completed_date = ?, overall = ?, passed = ?, report = ? WHERE id = ?"),
    reviews: db.prepare('SELECT * FROM exam_reviews WHERE user_id = ? ORDER BY id'),
    review: db.prepare('SELECT * FROM exam_reviews WHERE id = ? AND user_id = ?'),
    reviewsOf: db.prepare('SELECT * FROM exam_reviews WHERE exam_id = ?'),
    insertReview: db.prepare(`INSERT INTO exam_reviews (user_id, exam_id, skill, items, answers, created_date) VALUES (?, ?, ?, ?, '{}', ?)`),
    saveReview: db.prepare('UPDATE exam_reviews SET answers = ? WHERE id = ?'),
    finishReview: db.prepare('UPDATE exam_reviews SET status = ?, score = ?, completed_date = ? WHERE id = ?'),
    promote: db.prepare('UPDATE learning_paths SET current_stage_index = ? WHERE user_id = ?'),
    tutor: db.prepare("SELECT study_date, duration_ms, report FROM tutor_sessions WHERE user_id = ? AND status = 'ended'"),
    tutorPron: db.prepare(`SELECT t.pron, s.study_date FROM tutor_turns t JOIN tutor_sessions s ON s.id = t.session_id
      WHERE s.user_id = ? AND t.role = 'learner' AND t.pron IS NOT NULL`),
  };

  function requirePath(userId) {
    const p = q.path.get(userId);
    if (!p) throw new HttpError(409, 'placement_required');
    return p;
  }
  const anchorOf = (p) => p.created_at.slice(0, 10);

  function context(userId, sinceDate) {
    return {
      words: q.words.all(userId),
      completedDays: q.days.all(userId).map((r) => r.day_no),
      watchedVideos: q.videos.all(userId).map((r) => r.video_id),
      firstName: (q.name.get(userId)?.name || 'Sam').split(' ')[0],
      sinceDate,
    };
  }

  // ---------------- schedule ----------------
  function scheduleFor(userId, type, today) {
    const p = requirePath(userId);
    const all = q.exams.all(userId).filter((e) => e.type === type);
    const inProgress = all.find((e) => e.status === 'in_progress');
    if (inProgress) return { status: 'in_progress', examId: inProgress.id };
    const originals = all.filter((e) => !e.retake_of);
    const last = originals.at(-1);
    const dueDate = last ? addDays(last.created_date, PERIOD[type]) : addDays(anchorOf(p), PERIOD[type]);
    const lastCompleted = all.filter((e) => e.status === 'completed').at(-1);
    const base = { dueDate, daysLeft: Math.max(0, daysBetween(today, dueDate)), lastExamId: lastCompleted?.id ?? null, lastScore: lastCompleted?.overall ?? null, lastPassed: lastCompleted ? Boolean(lastCompleted.passed) : null };
    // a failed exam can be retaken once its personalised reviews are done (before the next one is due)
    if (lastCompleted && !lastCompleted.passed && today < dueDate) {
      const reviews = q.reviewsOf.all(lastCompleted.id);
      const pending = reviews.filter((r) => r.status !== 'done');
      const alreadyRetaken = all.some((e) => e.retake_of === (lastCompleted.retake_of || lastCompleted.id) && e.id > lastCompleted.id);
      if (pending.length) return { ...base, status: 'review_required', pendingReviews: pending.length };
      if (!alreadyRetaken) return { ...base, status: 'retake_available', retakeOf: lastCompleted.retake_of || lastCompleted.id };
    }
    if (alwaysOpen || today >= dueDate) return { ...base, status: 'available' };
    return { ...base, status: 'locked' };
  }

  function stageDto(p) {
    const s = STAGES[p.current_stage_index];
    const next = STAGES[p.current_stage_index + 1];
    return { index: p.current_stage_index, cefr: s.cefr, title: s.title, next: next ? { cefr: next.cefr, title: next.title } : null, level: LEVEL_INFO[p.level] };
  }

  function summaryRow(e) {
    const r = j(e.report);
    return { id: e.id, type: e.type, date: e.completed_date || e.created_date, status: e.status, overall: e.overall, passed: e.passed == null ? null : Boolean(e.passed), retake: Boolean(e.retake_of), sections: r?.sections?.map((s) => ({ skill: s.skill, score: s.score, assessed: s.assessed })) || null };
  }

  // ---------------- grading ----------------
  function grade(items, answers) {
    const per = items.map((it) => {
      const a = answers[it.idx];
      if (it.kind === 'speak') return { idx: it.idx, skill: it.skill, score: a?.score ?? null, skipped: !a || a.skipped, correct: (a?.score ?? 0) >= 70 };
      return { idx: it.idx, skill: it.skill, correct: a?.choice === it.answer, choice: a?.choice ?? null };
    });
    const sections = SKILLS.map((skill) => {
      const xs = per.filter((x) => x.skill === skill);
      if (skill === 'pronunciation') {
        const scored = xs.filter((x) => !x.skipped && x.score != null);
        return { skill, total: xs.length, correct: scored.filter((x) => x.correct).length, assessed: scored.length > 0, score: scored.length ? avg(scored.map((x) => x.score)) : null };
      }
      const correct = xs.filter((x) => x.correct).length;
      return { skill, total: xs.length, correct, assessed: xs.length > 0, score: xs.length ? Math.round((correct / xs.length) * 100) : null };
    }).map((s) => ({ ...s, status: !s.assessed ? 'not_assessed' : s.score >= 80 ? 'strong' : s.score >= PASS_SKILL ? 'ok' : 'weak' }));
    const assessed = sections.filter((s) => s.assessed);
    const overall = avg(assessed.map((s) => s.score)) ?? 0;
    const passed = overall >= PASS_OVERALL && assessed.every((s) => s.score >= PASS_SKILL);
    return { per, sections, overall, passed };
  }

  function lessonsToRedo(items, per) {
    const out = new Map();
    for (const x of per) {
      if (x.correct) continue;
      const src = items[x.idx].source;
      if (!src) continue;
      if (src.type === 'day') out.set(`day-${src.day}`, { type: 'day', day: src.day, skill: x.skill });
      if (src.type === 'video') out.set(`video-${src.id}`, { type: 'video', id: src.id, title: src.title, skill: x.skill });
    }
    const missedWords = [...new Set(per.filter((x) => !x.correct && items[x.idx].source?.type === 'word').map((x) => items[x.idx].source.id))];
    return { lessons: [...out.values()], missedWords: missedWords.map((id) => ({ id, en: WORD_BY_ID.get(id)?.en, ar: WORD_BY_ID.get(id)?.ar })) };
  }

  /** Month-over-month development of listening, conversation and pronunciation, from exams + everyday activity. */
  function development(userId, exam, today) {
    const from = addDays(today, -30);
    const prevFrom = addDays(today, -60);
    const inRange = (d, a, b) => d && d >= a && d < b;
    const tomorrow = addDays(today, 1);
    const exams = q.exams.all(userId).filter((e) => e.status === 'completed' && e.id !== exam.id);
    const skillAvg = (skill, a, b, type) => avg(exams.filter((e) => inRange(e.completed_date, a, b) && (!type || e.type === type)).flatMap((e) => (j(e.report)?.sections || []).filter((s) => s.skill === skill && s.assessed).map((s) => s.score)));
    const videos = q.videos.all(userId);
    const vq = (a, b) => avg(videos.filter((v) => inRange(v.quiz_date, a, b) && v.quiz_total).map((v) => Math.round((v.best_score / v.quiz_total) * 100)));
    const tutor = q.tutor.all(userId);
    const conv = (a, b) => {
      const s = tutor.filter((x) => inRange(x.study_date, a, b));
      const reps = s.map((x) => j(x.report)?.stats).filter(Boolean);
      const sentences = reps.reduce((n, r) => n + r.sentences, 0);
      const corrections = reps.reduce((n, r) => n + r.corrections, 0);
      return { sessions: s.length, minutes: Math.round(s.reduce((n, x) => n + x.duration_ms, 0) / 60000), sentences, correctionsPer10: sentences ? Math.round((corrections / sentences) * 100) / 10 : null };
    };
    const pron = (a, b) => avg(q.tutorPron.all(userId).filter((r) => inRange(r.study_date, a, b)).map((r) => j(r.pron)?.pronScore).filter((x) => typeof x === 'number'));
    return {
      listening: { examNow: null, weeklyAvg: skillAvg('listening', from, tomorrow, 'weekly'), examBefore: skillAvg('listening', prevFrom, from), videoQuizNow: vq(from, tomorrow), videoQuizBefore: vq(prevFrom, from), videosWatchedNow: videos.filter((v) => inRange(v.watched_date, from, tomorrow)).length },
      conversation: { weeklyAvg: skillAvg('conversation', from, tomorrow, 'weekly'), examBefore: skillAvg('conversation', prevFrom, from), tutorNow: conv(from, tomorrow), tutorBefore: conv(prevFrom, from) },
      pronunciation: { weeklyAvg: skillAvg('pronunciation', from, tomorrow, 'weekly'), examBefore: skillAvg('pronunciation', prevFrom, from), tutorNow: pron(from, tomorrow), tutorBefore: pron(prevFrom, from) },
    };
  }

  // ---------------- routes ----------------
  app.get('/api/exams', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.query.today);
    const p = requirePath(userId);
    const exams = q.exams.all(userId);
    res.json({
      today,
      stage: stageDto(p),
      weekly: scheduleFor(userId, 'weekly', today),
      monthly: scheduleFor(userId, 'monthly', today),
      passRules: { overall: PASS_OVERALL, skill: PASS_SKILL, review: REVIEW_PASS },
      reviews: q.reviews.all(userId).filter((r) => r.status !== 'done').map((r) => ({ id: r.id, examId: r.exam_id, skill: r.skill, count: j(r.items).length, createdDate: r.created_date })),
      history: exams.filter((e) => e.status === 'completed').map(summaryRow).reverse(),
    });
  });

  app.post('/api/exams', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.body?.today);
    const type = req.body?.type;
    if (!PERIOD[type]) throw new HttpError(400, 'invalid_exam_type');
    const sch = scheduleFor(userId, type, today);
    if (sch.status === 'in_progress') return res.json({ examId: sch.examId });
    if (sch.status === 'locked') throw new HttpError(409, 'exam_not_due');
    if (sch.status === 'review_required') throw new HttpError(409, 'review_required');
    const p = q.path.get(userId);
    const retakeOf = sch.status === 'retake_available' ? sch.retakeOf : null;
    const seed = `${userId}-${type}-${today}-${q.exams.all(userId).length}`;
    const items = buildExam(type, context(userId, addDays(today, -PERIOD[type])), seed);
    const { lastInsertRowid } = q.insert.run(userId, type, today, p.current_stage_index, JSON.stringify(items), retakeOf);
    res.status(201).json({ examId: Number(lastInsertRowid) });
  });

  app.get('/api/exams/:id', auth, (req, res) => {
    const e = q.exam.get(Number(req.params.id), req.user.id);
    if (!e) throw new HttpError(404, 'exam_not_found');
    const items = j(e.items);
    const answers = j(e.answers, {});
    const done = e.status === 'completed';
    res.json({
      exam: {
        id: e.id, type: e.type, status: e.status, createdDate: e.created_date, completedDate: e.completed_date, retake: Boolean(e.retake_of),
        items: items.map((it) => (done ? { ...publicItem(it), answer: it.answer, source: it.source } : publicItem(it))),
        answers, report: j(e.report),
      },
      speech: speech.enabled ? 'azure' : 'browser',
    });
  });

  function openExam(req) {
    const e = q.exam.get(Number(req.params.id), req.user.id);
    if (!e) throw new HttpError(404, 'exam_not_found');
    if (e.status !== 'in_progress') throw new HttpError(409, 'exam_completed');
    return e;
  }
  function itemOf(e, idx) {
    const it = j(e.items)[Number(idx)];
    if (!it) throw new HttpError(404, 'item_not_found');
    return it;
  }

  /** Save one answer (answers are saved as you go, so an exam can be resumed). */
  app.post('/api/exams/:id/answer', auth, (req, res) => {
    const e = openExam(req);
    const it = itemOf(e, req.body?.idx);
    const answers = j(e.answers, {});
    if (it.kind === 'speak') {
      if (req.body?.skip === true) answers[it.idx] = { skipped: true, score: null, method: 'skipped' };
      else if (typeof req.body?.transcript === 'string') {
        // browser speech recognition (no Azure): word-match estimate
        answers[it.idx] = { transcript: req.body.transcript.slice(0, 300), score: similarity(req.body.transcript, it.ref), method: 'estimate' };
      } else throw new HttpError(400, 'invalid_answer');
    } else {
      const c = req.body?.choice;
      if (!Number.isInteger(c) || c < 0 || c >= it.options.length) throw new HttpError(400, 'invalid_answer');
      answers[it.idx] = { choice: c };
    }
    q.saveAnswers.run(JSON.stringify(answers), e.id);
    res.json({ saved: answers[it.idx], answered: Object.keys(answers).length, total: j(e.items).length });
  });

  /** Pronunciation item scored by Azure against the target sentence. */
  app.post('/api/exams/:id/speech/:idx', auth, express.raw({ type: ['audio/wav', 'audio/x-wav', 'application/octet-stream'], limit: '4mb' }), async (req, res, next) => {
    try {
      const e = openExam(req);
      const it = itemOf(e, req.params.idx);
      if (it.kind !== 'speak') throw new HttpError(400, 'not_a_speaking_item');
      if (!speech.enabled) throw new HttpError(503, 'speech_not_configured');
      if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 4).toString() !== 'RIFF') throw new HttpError(400, 'invalid_audio');
      const r = await speech.recognize(req.body, { referenceText: it.ref });
      const score = r.pronunciation?.pronScore ?? r.pronunciation?.accuracy ?? (r.text ? similarity(r.text, it.ref) : 0);
      const answers = j(q.exam.get(e.id, req.user.id).answers, {});
      answers[it.idx] = { transcript: r.text, score: Math.round(score), method: 'azure', words: r.pronunciation?.words || [] };
      q.saveAnswers.run(JSON.stringify(answers), e.id);
      res.json({ saved: answers[it.idx] });
    } catch (err) {
      if (err.code === 'speech_auth' || err.code === 'speech_failed') return next(new HttpError(502, err.code));
      return next(err);
    }
  });

  app.post('/api/exams/:id/submit', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.body?.today);
    const e = openExam(req);
    const items = j(e.items);
    const answers = j(e.answers, {});
    const missing = items.filter((it) => !answers[it.idx]).map((it) => it.idx);
    if (missing.length) return res.status(400).json({ error: 'answer_all_questions', missing });

    const g = grade(items, answers);
    const redo = lessonsToRedo(items, g.per);
    if (redo.missedWords.length) markWordsDue(userId, redo.missedWords.map((w) => w.id), today); // missed words come back in today's word review
    const strengths = g.sections.filter((s) => s.status === 'strong').map((s) => s.skill);
    const weaknesses = g.sections.filter((s) => s.status === 'weak').map((s) => s.skill);
    const report = {
      type: e.type, overall: g.overall, passed: g.passed, rules: { overall: PASS_OVERALL, skill: PASS_SKILL },
      sections: g.sections, strengths, weaknesses,
      needsWork: g.sections.filter((s) => s.status === 'ok').map((s) => s.skill),
      recommendations: g.sections.filter((s) => s.assessed && s.score < 80).map((s) => ({ skill: s.skill, status: s.status, ...RECOMMENDATIONS[s.skill] })),
      notAssessed: g.sections.filter((s) => !s.assessed).map((s) => s.skill),
      lessonsToRedo: redo.lessons, missedWords: redo.missedWords,
      items: g.per,
    };

    // personalised review for every failed skill
    const reviews = [];
    const ctx = context(userId, addDays(today, -PERIOD[e.type]));
    for (const skill of weaknesses) {
      const missed = g.per.filter((x) => x.skill === skill && !x.correct).map((x) => items[x.idx]);
      const rItems = buildReview(skill, missed, ctx, `${e.id}-${skill}`);
      const { lastInsertRowid } = q.insertReview.run(userId, e.id, skill, JSON.stringify(rItems), today);
      reviews.push({ id: Number(lastInsertRowid), skill, count: rItems.length });
    }
    report.reviews = reviews;

    // monthly: compare with last month, development, and the stage decision
    if (e.type === 'monthly') {
      const prev = q.exams.all(userId).filter((x) => x.type === 'monthly' && x.status === 'completed' && x.id !== e.id).at(-1);
      const prevSections = prev ? j(prev.report).sections : null;
      report.comparison = {
        previous: prev ? { id: prev.id, date: prev.completed_date, overall: prev.overall } : null,
        overallDelta: prev ? g.overall - prev.overall : null,
        skills: g.sections.map((s) => {
          const ps = prevSections?.find((x) => x.skill === s.skill);
          return { skill: s.skill, now: s.score, before: ps?.assessed ? ps.score : null, delta: s.assessed && ps?.assessed ? s.score - ps.score : null };
        }),
      };
      const dev = development(userId, e, today);
      dev.listening.examNow = g.sections.find((s) => s.skill === 'listening').score;
      dev.conversation.examNow = g.sections.find((s) => s.skill === 'conversation').score;
      dev.pronunciation.examNow = g.sections.find((s) => s.skill === 'pronunciation').score;
      report.development = dev;
      const p = q.path.get(userId);
      if (g.passed && p.current_stage_index < STAGES.length - 1) {
        q.promote.run(p.current_stage_index + 1, userId);
        report.promotion = { from: stageDto(p), to: stageDto({ ...p, current_stage_index: p.current_stage_index + 1 }) };
      } else {
        report.promotion = null;
        report.notReadyBecause = g.passed ? [] : [...(g.overall < PASS_OVERALL ? ['overall'] : []), ...weaknesses];
      }
    }

    q.finish.run(today, g.overall, g.passed ? 1 : 0, JSON.stringify(report), e.id);
    res.json({ report });
  });

  // ---------------- personalised reviews ----------------
  app.get('/api/exams/reviews/:id', auth, (req, res) => {
    const r = q.review.get(Number(req.params.id), req.user.id);
    if (!r) throw new HttpError(404, 'review_not_found');
    const items = j(r.items);
    res.json({
      review: { id: r.id, examId: r.exam_id, skill: r.skill, status: r.status, score: r.score, items: items.map((it) => (r.status === 'done' ? it : publicItem(it))), answers: j(r.answers, {}), recommendation: RECOMMENDATIONS[r.skill] },
      speech: speech.enabled ? 'azure' : 'browser',
    });
  });

  app.post('/api/exams/reviews/:id/answer', auth, (req, res) => {
    const r = q.review.get(Number(req.params.id), req.user.id);
    if (!r) throw new HttpError(404, 'review_not_found');
    const items = j(r.items);
    const it = items[Number(req.body?.idx)];
    if (!it) throw new HttpError(404, 'item_not_found');
    const answers = j(r.answers, {});
    let correct;
    if (it.kind === 'speak') {
      const score = typeof req.body?.score === 'number' ? Math.max(0, Math.min(100, req.body.score)) : typeof req.body?.transcript === 'string' ? similarity(req.body.transcript, it.ref) : null;
      if (score == null) throw new HttpError(400, 'invalid_answer');
      correct = score >= 70;
      answers[it.idx] = { score, correct };
    } else {
      const c = req.body?.choice;
      if (!Number.isInteger(c) || c < 0 || c >= it.options.length) throw new HttpError(400, 'invalid_answer');
      correct = c === it.answer;
      answers[it.idx] = { choice: c, correct };
    }
    q.saveReview.run(JSON.stringify(answers), r.id);
    // immediate feedback is part of a review (unlike the exam)
    res.json({ correct, answer: it.kind === 'speak' ? null : it.answer });
  });

  app.post('/api/exams/reviews/:id/finish', auth, (req, res) => {
    const r = q.review.get(Number(req.params.id), req.user.id);
    if (!r) throw new HttpError(404, 'review_not_found');
    const items = j(r.items);
    const answers = j(r.answers, {});
    if (items.some((it) => !answers[it.idx])) throw new HttpError(400, 'answer_all_questions');
    const score = Math.round((items.filter((it) => answers[it.idx].correct).length / items.length) * 100);
    const done = score >= REVIEW_PASS;
    // not good enough yet: the answers are cleared so the review can be tried again
    q.finishReview.run(done ? 'done' : 'pending', score, done ? localDate(req.body?.today) : null, r.id);
    if (!done) q.saveReview.run('{}', r.id);
    res.json({ score, done, required: REVIEW_PASS });
  });

  return {
    summary(userId, today) {
      if (!q.path.get(userId)) return null;
      const w = scheduleFor(userId, 'weekly', today);
      const m = scheduleFor(userId, 'monthly', today);
      return { weekly: w, monthly: m, pendingReviews: q.reviews.all(userId).filter((r) => r.status !== 'done').length };
    },
  };
}

