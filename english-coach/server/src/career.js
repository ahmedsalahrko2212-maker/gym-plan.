/**
 * Phase 7 — professional English ("Career" section).
 *  - field tracks (general / tech / customer / health): specialised words → personal notebook + spaced repetition,
 *    workplace terms, a model dialogue and a quiz;
 *  - communication units for every job (colleagues, meetings, problems, questions, phone, interviews, customers, emails):
 *    key phrases, a model dialogue, a quiz (answers checked on the server) and an AI role-play scenario;
 *  - email writing with rule-based checks (always) + Claude feedback (when an API key is configured).
 * Everything is saved per user in career_progress / career_writing.
 */
import { TRACKS, UNITS, trackById, unitById } from './data/professional.js';
import { WORD_BY_ID, slug } from './data/wordBank.js';
import { seededShuffle } from './data/starterCourse.js';
import { scenarioById } from './tutor/scenarios.js';

export const UNIT_PASS = 70; // % to complete a unit or track quiz
const MAX_EMAIL = 2000;

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** "Meaning" question for a phrase: its Arabic among Arabic meanings of other phrases of the same list. */
function phraseQuestion(list, i, seed) {
  const x = list[i];
  const others = seededShuffle(list.filter((_, k) => k !== i).map((o) => o.ar), hash(`${seed}|${x.en}`)).slice(0, 3);
  const options = seededShuffle([x.ar, ...others], hash(`${seed}|${x.en}|o`));
  return { kind: 'phrase', prompt: { en: x.en }, audio: x.en, options, answer: options.indexOf(x.ar) };
}

/** Quiz for a unit: dialogue comprehension + every key phrase. Deterministic, so the server can re-check. */
export function unitQuiz(unit) {
  const comp = unit.questions.map((qq) => ({ kind: 'dialogue', prompt: qq.prompt, options: qq.options, answer: qq.answer }));
  const phr = unit.phrases.map((_, i) => phraseQuestion(unit.phrases, i, unit.id));
  return [...comp, ...phr].map((qq, idx) => ({ idx, ...qq }));
}

/** Quiz for a field track: workplace terms + the specialised words (English → Arabic). */
export function trackQuiz(track) {
  const terms = track.terms.map((_, i) => phraseQuestion(track.terms, i, track.id));
  const wordList = track.words.map((w) => ({ en: w[0], ar: w[1] }));
  const words = seededShuffle(wordList.map((_, i) => i), hash(`${track.id}|w`)).slice(0, 6).map((i) => phraseQuestion(wordList, i, `${track.id}w`));
  return seededShuffle([...terms, ...words], hash(`${track.id}|order`)).map((qq, idx) => ({ idx, ...qq }));
}

const hideAnswer = ({ answer, ...qq }) => qq;

/** Rule-based checks for a work email (no AI needed). Returns checks + score 0-100. */
export function checkEmail(text, task) {
  const t = String(text || '').trim();
  const lines = t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const words = t.match(/[A-Za-z']+/g) || [];
  const lower = t.toLowerCase();
  const sentences = t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((x) => /[a-z]/i.test(x));
  const capitalised = sentences.filter((x) => /^[^a-z]*[A-Z0-9]/.test(x)).length;
  const checks = [
    { id: 'greeting', ok: /^(dear|hi|hello|good (morning|afternoon|evening))\b/i.test(lines[0] || ''), weight: 15 },
    { id: 'closing', ok: /(best regards|kind regards|regards|best wishes|sincerely|thank you|thanks)[\s\S]{0,60}$/i.test(t), weight: 15 },
    { id: 'polite', ok: /\b(please|could you|can you|would you|thank)/i.test(t), weight: 15 },
    { id: 'keywords', ok: task.keywords.every((k) => lower.includes(k)), weight: 25, missing: task.keywords.filter((k) => !lower.includes(k)) },
    { id: 'length', ok: words.length >= 20 && words.length <= 160, weight: 15, words: words.length },
    { id: 'capitals', ok: sentences.length > 0 && capitalised / sentences.length >= 0.8 && !/(^|[\s,.])i([\s'’]|$)/.test(t), weight: 15 },
  ];
  const score = checks.reduce((n, c) => n + (c.ok ? c.weight : 0), 0);
  return { checks: checks.map(({ weight, ...c }) => c), score };
}

export function registerCareer(app, { db, auth, HttpError, localDate, ai, vocab, speech = { enabled: false } }) {
  const voice = () => (speech.enabled ? 'azure' : 'browser');
  const q = {
    track: db.prepare('SELECT career_track FROM profiles WHERE user_id = ?'),
    setTrack: db.prepare("UPDATE profiles SET career_track = ?, updated_at = datetime('now') WHERE user_id = ?"),
    progress: db.prepare('SELECT * FROM career_progress WHERE user_id = ?'),
    one: db.prepare('SELECT * FROM career_progress WHERE user_id = ? AND item_type = ? AND item_id = ?'),
    save: db.prepare(`INSERT INTO career_progress (user_id, item_type, item_id, attempts, last_score, best_score, total, completed, last_date)
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, item_type, item_id) DO UPDATE SET attempts = attempts + 1, last_score = excluded.last_score,
        best_score = MAX(COALESCE(best_score, 0), excluded.best_score), total = excluded.total,
        completed = MAX(completed, excluded.completed), last_date = excluded.last_date`),
    writings: db.prepare('SELECT * FROM career_writing WHERE user_id = ? ORDER BY id DESC LIMIT 30'),
    insertWriting: db.prepare('INSERT INTO career_writing (user_id, task_id, text, checks, ai, score, created_date) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    tutorCount: db.prepare("SELECT scenario, COUNT(*) AS n FROM tutor_sessions WHERE user_id = ? AND scenario LIKE 'pro-%' GROUP BY scenario"),
  };
  const j = (s) => (s ? JSON.parse(s) : null);
  const currentTrack = (userId) => trackById(q.track.get(userId)?.career_track || 'general');
  const progressMap = (userId) => Object.fromEntries(q.progress.all(userId).map((r) => [`${r.item_type}:${r.item_id}`, r]));
  const progDto = (r, total) => (r
    ? { attempts: r.attempts, lastScore: r.last_score, bestScore: r.best_score, total: r.total, completed: Boolean(r.completed), lastDate: r.last_date }
    : { attempts: 0, lastScore: null, bestScore: null, total, completed: false, lastDate: null });
  const wordIds = (track) => track.words.map((w) => slug(w[0]));
  const writingsDone = (userId) => new Set(q.writings.all(userId).filter((w) => w.score >= UNIT_PASS).map((w) => w.task_id));

  function summary(userId, today) {
    const track = currentTrack(userId);
    const prog = progressMap(userId);
    const states = vocab.states(userId, wordIds(track), today);
    const unitsDone = UNITS.filter((u) => prog[`unit:${u.id}`]?.completed).length;
    const next = UNITS.find((u) => !prog[`unit:${u.id}`]?.completed) || null;
    return {
      track: { id: track.id, icon: track.icon, title: track.title },
      unitsDone, unitsTotal: UNITS.length,
      trackWordsSaved: Object.values(states).filter(Boolean).length, trackWordsTotal: track.words.length,
      trackQuizDone: Boolean(prog[`track:${track.id}`]?.completed),
      next: next ? { id: next.id, icon: next.icon, title: next.title } : null,
    };
  }

  // ---------------- overview ----------------
  app.get('/api/career', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.query.today);
    const prog = progressMap(userId);
    const tutorCounts = Object.fromEntries(q.tutorCount.all(userId).map((r) => [r.scenario, r.n]));
    const done = writingsDone(userId);
    res.json({
      current: currentTrack(userId).id,
      ai: ai.enabled, speech: voice(),
      tracks: TRACKS.map((t) => {
        const st = vocab.states(userId, wordIds(t), today);
        return {
          id: t.id, icon: t.icon, title: t.title, description: t.description,
          wordsTotal: t.words.length, wordsSaved: Object.values(st).filter(Boolean).length,
          quiz: progDto(prog[`track:${t.id}`], t.terms.length + 6),
        };
      }),
      units: UNITS.map((u) => ({
        id: u.id, icon: u.icon, title: u.title, goal: u.goal,
        quiz: progDto(prog[`unit:${u.id}`], u.questions.length + u.phrases.length),
        roleplay: u.tutor ? { scenario: u.tutor, practiced: tutorCounts[u.tutor] || 0 } : null,
        writing: u.writingTasks ? { done: u.writingTasks.filter((w) => done.has(w.id)).length, total: u.writingTasks.length } : null,
      })),
      summary: summary(userId, today),
    });
  });

  app.put('/api/career/track', auth, (req, res) => {
    const id = req.body?.track;
    if (!TRACKS.some((t) => t.id === id)) throw new HttpError(400, 'invalid_track');
    q.setTrack.run(id, req.user.id);
    res.json({ current: id });
  });

  // ---------------- field tracks ----------------
  app.get('/api/career/tracks/:id', auth, (req, res) => {
    const t = TRACKS.find((x) => x.id === req.params.id);
    if (!t) throw new HttpError(404, 'track_not_found');
    const today = localDate(req.query.today);
    const ids = wordIds(t);
    const st = vocab.states(req.user.id, ids, today);
    res.json({
      track: {
        id: t.id, icon: t.icon, title: t.title, description: t.description, terms: t.terms, dialogue: t.dialogue,
        words: ids.map((id) => ({ ...WORD_BY_ID.get(id), state: st[id] })),
      },
      current: currentTrack(req.user.id).id,
      quiz: trackQuiz(t).map(hideAnswer),
      progress: progDto(q.one.get(req.user.id, 'track', t.id), t.terms.length + 6),
      speech: voice(),
    });
  });

  /** Save specialised words to the personal notebook (they then come back in spaced-repetition review). */
  app.post('/api/career/tracks/:id/words', auth, (req, res) => {
    const t = TRACKS.find((x) => x.id === req.params.id);
    if (!t) throw new HttpError(404, 'track_not_found');
    const today = localDate(req.body?.today);
    const all = wordIds(t);
    const wanted = req.body?.wordId ? [req.body.wordId] : all;
    if (!wanted.every((id) => all.includes(id))) throw new HttpError(400, 'invalid_word');
    const added = wanted.filter((id) => vocab.addWord(req.user.id, id, today, 'career'));
    res.json({ added: added.length, states: vocab.states(req.user.id, all, today) });
  });

  app.post('/api/career/tracks/:id/quiz', auth, (req, res) => {
    const t = TRACKS.find((x) => x.id === req.params.id);
    if (!t) throw new HttpError(404, 'track_not_found');
    res.json(gradeAndSave(req, 'track', t.id, trackQuiz(t)));
  });

  // ---------------- communication units ----------------
  app.get('/api/career/units/:id', auth, (req, res) => {
    const u = unitById(req.params.id);
    if (!u) throw new HttpError(404, 'unit_not_found');
    const sc = u.tutor ? scenarioById(u.tutor) : null;
    const done = writingsDone(req.user.id);
    res.json({
      unit: {
        id: u.id, icon: u.icon, title: u.title, goal: u.goal, phrases: u.phrases, dialogue: u.dialogue,
        roleplay: sc ? { scenario: sc.id, title: sc.title, goal: sc.goal } : null,
        writingTasks: u.writingTasks?.map((w) => ({ id: w.id, prompt: w.prompt, keywords: w.keywords, done: done.has(w.id) })) || null,
      },
      quiz: unitQuiz(u).map(hideAnswer),
      progress: progDto(q.one.get(req.user.id, 'unit', u.id), u.questions.length + u.phrases.length),
      writings: u.writingTasks ? q.writings.all(req.user.id).filter((w) => u.writingTasks.some((x) => x.id === w.task_id)).map(writingDto) : [],
      ai: ai.enabled, speech: voice(),
    });
  });

  app.post('/api/career/units/:id/quiz', auth, (req, res) => {
    const u = unitById(req.params.id);
    if (!u) throw new HttpError(404, 'unit_not_found');
    res.json(gradeAndSave(req, 'unit', u.id, unitQuiz(u)));
  });

  function gradeAndSave(req, type, id, quiz) {
    const given = req.body?.answers;
    if (!Array.isArray(given) || given.length !== quiz.length || !given.every((v, i) => Number.isInteger(v) && v >= 0 && v < quiz[i].options.length)) {
      throw new HttpError(400, 'answer_all_questions');
    }
    const today = localDate(req.body?.today);
    const correct = quiz.filter((qq, i) => given[i] === qq.answer).length;
    const score = Math.round((correct / quiz.length) * 100);
    const passed = score >= UNIT_PASS;
    q.save.run(req.user.id, type, id, score, score, quiz.length, passed ? 1 : 0, today);
    return { score, correct, total: quiz.length, passed, answers: quiz.map((qq) => qq.answer), progress: progDto(q.one.get(req.user.id, type, id), quiz.length) };
  }

  // ---------------- email writing ----------------
  function writingDto(w) {
    return { id: w.id, taskId: w.task_id, text: w.text, checks: j(w.checks), ai: j(w.ai), score: w.score, date: w.created_date };
  }

  app.post('/api/career/writing', auth, async (req, res) => {
    const task = UNITS.flatMap((u) => u.writingTasks || []).find((w) => w.id === req.body?.taskId);
    if (!task) throw new HttpError(400, 'invalid_task');
    const text = typeof req.body?.text === 'string' ? req.body.text.replace(/\r/g, '').trim() : '';
    if (text.length < 10) throw new HttpError(400, 'email_too_short');
    if (text.length > MAX_EMAIL) throw new HttpError(400, 'email_too_long');
    const today = localDate(req.body?.today);
    const rules = checkEmail(text, task);
    let aiOut = null;
    let aiError = null;
    if (ai.enabled && typeof ai.writing === 'function') {
      try {
        const r = await ai.writing({ task: task.prompt.en, text });
        const o = r.output;
        aiOut = {
          score: Math.max(0, Math.min(100, Math.round(o.score))), corrected: String(o.corrected).slice(0, 4000),
          feedbackAr: String(o.feedback_ar).slice(0, 1500),
          mistakes: (o.mistakes || []).slice(0, 4).map((m) => ({ wrong: String(m.wrong).slice(0, 300), right: String(m.right).slice(0, 300), explanationAr: String(m.explanation_ar).slice(0, 500) })),
          usefulPhrase: o.useful_phrase ? { en: String(o.useful_phrase.en).slice(0, 200), ar: String(o.useful_phrase.ar).slice(0, 200) } : null,
        };
      } catch (e) {
        aiError = e.code || 'ai_unavailable';
      }
    }
    const score = aiOut ? Math.round((rules.score + aiOut.score) / 2) : rules.score;
    const { lastInsertRowid } = q.insertWriting.run(req.user.id, task.id, text, JSON.stringify(rules.checks), aiOut ? JSON.stringify(aiOut) : null, score, today);
    res.status(201).json({ writing: { id: Number(lastInsertRowid), taskId: task.id, text, checks: rules.checks, ai: aiOut, score, date: today }, passed: score >= UNIT_PASS, aiError });
  });

  return { summary };
}
