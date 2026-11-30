/**
 * Phase 3 — vocabulary: daily word sets, quizzes, personal notebook and spaced repetition.
 *
 * Spaced repetition (a simplified SM-2, like Anki):
 *  - correct answer: interval 1 day → 3 days → previous × ease (ease grows slowly, max 3.0)
 *  - wrong answer:   interval resets to 0 (due again TODAY), ease drops by 0.2 (min 1.3), lapses + 1
 *    → a word you get wrong comes back today, then tomorrow, and keeps shorter intervals afterwards.
 *  - "mastered" = interval ≥ 21 days; "forgotten" = last answer was wrong.
 */
import { WORDS, WORD_BY_ID, WORD_BY_EN, TOPICS, POS } from './data/wordBank.js';

export const MASTERED_DAYS = 21;
const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const REVIEW_LIMIT = 20;
const QTYPES = ['meaning', 'listen', 'reverse', 'gap'];

// ---------- dates ----------
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- SRS (pure; exported for tests) ----------
export function newCard() {
  return { reps: 0, interval_days: 0, ease: START_EASE, lapses: 0, correct_count: 0, wrong_count: 0, last_result: null, last_reviewed: null, due_date: null };
}

export function schedule(card, correct, today) {
  const c = { ...card };
  if (correct) {
    const relearning = c.last_result === 0;
    if (relearning || c.reps === 0) c.interval_days = 1;
    else if (c.reps === 1) c.interval_days = 3;
    else c.interval_days = Math.max(c.interval_days + 1, Math.round(c.interval_days * c.ease));
    if (!relearning) c.ease = Math.min(MAX_EASE, c.ease + 0.05);
    c.reps = relearning ? 1 : c.reps + 1;
    c.correct_count += 1;
    c.last_result = 1;
  } else {
    if (c.reps > 0) c.lapses += 1; // forgetting something you knew
    c.reps = 0;
    c.interval_days = 0;
    c.ease = Math.max(MIN_EASE, Math.round((c.ease - 0.2) * 100) / 100);
    c.wrong_count += 1;
    c.last_result = 0;
  }
  c.last_reviewed = today;
  c.due_date = addDays(today, c.interval_days);
  return c;
}

export function statusOf(card, today) {
  if (card.last_result === 0) return 'forgotten';
  if (card.interval_days >= MASTERED_DAYS) return 'mastered';
  if (card.due_date && card.due_date <= today) return 'due';
  return 'learning';
}

// ---------- deterministic randomness ----------
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = hash(String(seed)) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(arr, seed) {
  const r = rng(seed); const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- questions ----------
const core = (en) => en.replace(/\.\.\.|\?|\(.*?\)/g, '').trim();
function gapSentence(w) {
  const c = core(w.en);
  if (!c) return null;
  const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return re.test(w.example) ? w.example.replace(re, '_____') : null;
}

function distractors(w, field, seed, n = 3) {
  const same = WORDS.filter((x) => x.id !== w.id && x.topic === w.topic);
  const rest = WORDS.filter((x) => x.id !== w.id && x.topic !== w.topic);
  const pool = [...shuffle(same, `${seed}s`), ...shuffle(rest, `${seed}r`)];
  const out = [];
  const val = (x) => (field === 'ar' ? x.ar : x.en);
  for (const x of pool) {
    if (out.length >= n) break;
    if (val(x) !== val(w) && !out.includes(val(x)) && (field !== 'en' || core(x.en) !== core(w.en))) out.push(val(x));
  }
  return out;
}

/** Build one question. Same (word, type, seed) always gives the same question — the server re-checks answers. */
export function makeQuestion(w, type, seed) {
  let t = QTYPES.includes(type) ? type : 'meaning';
  const sentence = t === 'gap' ? gapSentence(w) : null;
  if (t === 'gap' && !sentence) t = 'reverse';
  const field = t === 'meaning' ? 'ar' : 'en';
  const correct = field === 'ar' ? w.ar : (t === 'gap' ? core(w.en) : w.en);
  const others = distractors(w, field, `${w.id}|${t}|${seed}`).map((x) => (t === 'gap' ? core(x) : x));
  const options = shuffle([correct, ...others], `${w.id}|${t}|${seed}|o`);
  const q = { qid: `${w.id}~${t}~${seed}`, type: t, wordId: w.id, options, answer: options.indexOf(correct) };
  if (t === 'meaning') Object.assign(q, { word: w.en, ipa: w.ipa, audio: w.en });
  if (t === 'listen') Object.assign(q, { audio: w.en });
  if (t === 'reverse') Object.assign(q, { ar: w.ar });
  if (t === 'gap') Object.assign(q, { sentence, hint: w.exampleAr });
  return q;
}
const hideAnswer = ({ answer, ...q }) => q;

export function parseQid(qid) {
  const [wordId, type, ...rest] = String(qid || '').split('~');
  return { wordId, type, seed: rest.join('~') };
}

/** Two questions per word, mixed order. */
export function setQuiz(setId, wordIds) {
  const qs = wordIds.flatMap((id, i) => {
    const w = WORD_BY_ID.get(id);
    return [makeQuestion(w, i % 2 ? 'listen' : 'meaning', `set${setId}`), makeQuestion(w, i % 2 ? 'reverse' : 'gap', `set${setId}`)];
  });
  return shuffle(qs, `set${setId}|order`);
}

// ======================================================================
export function registerVocab(app, { db, auth, HttpError, tx, localDate, getWordsCap = () => null }) {
  const q = {
    card: db.prepare('SELECT * FROM user_words WHERE user_id = ? AND word_id = ?'),
    cards: db.prepare('SELECT * FROM user_words WHERE user_id = ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM user_words WHERE user_id = ?'),
    insertCard: db.prepare(`INSERT OR IGNORE INTO user_words
      (user_id, word_id, source, added_date, reps, interval_days, ease, lapses, correct_count, wrong_count, last_result, last_reviewed, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    saveCard: db.prepare(`UPDATE user_words SET reps=?, interval_days=?, ease=?, lapses=?, correct_count=?, wrong_count=?,
      last_result=?, last_reviewed=?, due_date=? WHERE user_id=? AND word_id=?`),
    log: db.prepare('INSERT INTO review_log (user_id, word_id, study_date, correct, kind) VALUES (?, ?, ?, ?, ?)'),
    history: db.prepare('SELECT study_date, correct, kind FROM review_log WHERE user_id = ? AND word_id = ? ORDER BY id DESC LIMIT 12'),
    fav: db.prepare('UPDATE user_words SET favorite = ? WHERE user_id = ? AND word_id = ?'),
    lastSet: db.prepare('SELECT * FROM word_sets WHERE user_id = ? ORDER BY set_no DESC LIMIT 1'),
    set: db.prepare('SELECT * FROM word_sets WHERE id = ? AND user_id = ?'),
    insertSet: db.prepare('INSERT INTO word_sets (user_id, set_no, created_date, word_ids) VALUES (?, ?, ?, ?)'),
    finishSet: db.prepare("UPDATE word_sets SET status = 'completed', completed_date = ?, quiz_result = ? WHERE id = ?"),
    perDay: db.prepare('SELECT words_per_day FROM profiles WHERE user_id = ?'),
    legacy: db.prepare('SELECT word, learned_at FROM learned_words WHERE user_id = ?'),
  };

  // ---------- card helpers ----------
  function addCard(userId, wordId, source, today, card) {
    const c = card || newCard();
    q.insertCard.run(userId, wordId, source, today, c.reps, c.interval_days, c.ease, c.lapses, c.correct_count, c.wrong_count, c.last_result, c.last_reviewed, c.due_date ?? today);
  }
  function answer(userId, wordId, correct, today, kind) {
    const row = q.card.get(userId, wordId);
    if (!row) return null;
    const next = schedule(row, correct, today);
    q.saveCard.run(next.reps, next.interval_days, next.ease, next.lapses, next.correct_count, next.wrong_count, next.last_result, next.last_reviewed, next.due_date, userId, wordId);
    q.log.run(userId, wordId, today, correct ? 1 : 0, kind);
    return next;
  }

  /** Words learned before phase 3 (learned_words table) join the notebook. */
  function syncLegacy(userId, today) {
    const have = new Set(q.cards.all(userId).map((r) => r.word_id));
    for (const r of q.legacy.all(userId)) {
      const w = WORD_BY_EN.get(r.word.toLowerCase());
      if (w && !have.has(w.id)) { addCard(userId, w.id, 'lesson', today, { ...newCard(), reps: 1, interval_days: 1, due_date: addDays(today, 1), last_result: 1 }); have.add(w.id); }
    }
  }

  function cardDto(row, today) {
    const w = WORD_BY_ID.get(row.word_id);
    return {
      ...w, posLabel: POS[w.pos],
      state: {
        status: statusOf(row, today), favorite: Boolean(row.favorite), source: row.source, addedDate: row.added_date,
        dueDate: row.due_date, intervalDays: row.interval_days, reps: row.reps, lapses: row.lapses, ease: row.ease,
        correct: row.correct_count, wrong: row.wrong_count, lastResult: row.last_result, lastReviewed: row.last_reviewed,
        dueToday: row.due_date <= today,
      },
    };
  }

  const ownSetting = (userId) => q.perDay.get(userId)?.words_per_day || 6;
  /** The smart coach lowers new words per day while the learner is forgetting words (more review, less new). */
  const wordsPerDay = (userId, today) => { const cap = today ? getWordsCap(userId, today) : null; return cap ? Math.min(ownSetting(userId), cap) : ownSetting(userId); };

  function summary(userId, today) {
    syncLegacy(userId, today);
    const cards = q.cards.all(userId);
    const counts = { learned: cards.length, mastered: 0, forgotten: 0, learning: 0, dueToday: 0, favorites: 0 };
    const byTopic = Object.fromEntries(TOPICS.map((t) => [t.id, 0]));
    for (const c of cards) {
      const st = statusOf(c, today);
      if (st === 'mastered') counts.mastered++;
      else if (st === 'forgotten') counts.forgotten++;
      else counts.learning++;
      if (c.due_date <= today) counts.dueToday++;
      if (c.favorite) counts.favorites++;
      byTopic[WORD_BY_ID.get(c.word_id).topic]++;
    }
    const last = q.lastSet.get(userId);
    let todaySet = { status: 'new', count: wordsPerDay(userId, today) };
    if (last && last.status === 'learning') todaySet = { status: 'learning', id: last.id, setNo: last.set_no, count: JSON.parse(last.word_ids).length };
    else if (last && last.completed_date === today) todaySet = { status: 'done', id: last.id, setNo: last.set_no, count: JSON.parse(last.word_ids).length };
    const remaining = WORDS.filter((w) => !w.track && !cards.some((c) => c.word_id === w.id)).length;
    if (todaySet.status === 'new' && remaining === 0) todaySet = { status: 'bank_finished', count: 0 };
    return {
      ...counts, bankTotal: WORDS.filter((w) => !w.track).length, remaining, wordsPerDay: ownSetting(userId), wordsToday: wordsPerDay(userId, today), todaySet,
      topics: TOPICS.map((t) => ({ ...t, learned: byTopic[t.id], total: WORDS.filter((w) => w.topic === t.id).length })),
    };
  }

  function setDto(set, userId, today) {
    const ids = JSON.parse(set.word_ids);
    return {
      id: set.id, setNo: set.set_no, status: set.status, createdDate: set.created_date, completedDate: set.completed_date,
      words: ids.map((id) => ({ ...WORD_BY_ID.get(id), posLabel: POS[WORD_BY_ID.get(id).pos] })),
      result: set.quiz_result ? JSON.parse(set.quiz_result) : null,
      topic: TOPICS.find((t) => t.id === WORD_BY_ID.get(ids[0]).topic),
      today,
    };
  }

  // ---------- routes ----------
  app.get('/api/words/summary', auth, (req, res) => {
    res.json(summary(req.user.id, localDate(req.query.today)));
  });

  app.get('/api/words/topics', auth, (_req, res) => res.json({ topics: TOPICS, pos: POS }));

  app.put('/api/words/settings', auth, (req, res) => {
    const n = Number(req.body?.wordsPerDay);
    if (!Number.isInteger(n) || n < 5 || n > 8) throw new HttpError(400, 'invalid_words_per_day');
    db.prepare('UPDATE profiles SET words_per_day = ? WHERE user_id = ?').run(n, req.user.id);
    res.json({ wordsPerDay: n });
  });

  /** Today's word set: continue an unfinished one, or create a new one (one new set per day). */
  app.post('/api/words/sets/today', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.body?.today);
    syncLegacy(userId, today);
    const last = q.lastSet.get(userId);
    if (last && last.status === 'learning') return res.json({ set: setDto(last, userId, today) });
    if (last && last.completed_date === today) return res.json({ set: setDto(last, userId, today), doneToday: true });
    const have = new Set(q.cards.all(userId).map((r) => r.word_id));
    const ids = WORDS.filter((w) => !w.track && !have.has(w.id)).slice(0, wordsPerDay(userId, today)).map((w) => w.id);
    if (!ids.length) throw new HttpError(409, 'bank_finished');
    const { lastInsertRowid } = q.insertSet.run(userId, (last?.set_no || 0) + 1, today, JSON.stringify(ids));
    res.status(201).json({ set: setDto(q.set.get(lastInsertRowid, userId), userId, today) });
  });

  app.get('/api/words/sets/:id', auth, (req, res) => {
    const set = q.set.get(Number(req.params.id), req.user.id);
    if (!set) throw new HttpError(404, 'set_not_found');
    res.json({ set: setDto(set, req.user.id, localDate(req.query.today)) });
  });

  app.get('/api/words/sets/:id/quiz', auth, (req, res) => {
    const set = q.set.get(Number(req.params.id), req.user.id);
    if (!set) throw new HttpError(404, 'set_not_found');
    if (set.status !== 'learning') throw new HttpError(409, 'set_already_completed');
    res.json({ questions: setQuiz(set.id, JSON.parse(set.word_ids)).map(hideAnswer) });
  });

  app.post('/api/words/sets/:id/quiz', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.body?.today);
    const set = q.set.get(Number(req.params.id), userId);
    if (!set) throw new HttpError(404, 'set_not_found');
    if (set.status !== 'learning') throw new HttpError(409, 'set_already_completed');
    const ids = JSON.parse(set.word_ids);
    const qs = setQuiz(set.id, ids);
    const given = req.body?.answers;
    if (!Array.isArray(given) || given.length !== qs.length || !given.every((v, i) => Number.isInteger(v) && v >= 0 && v < qs[i].options.length)) {
      throw new HttpError(400, 'answer_all_questions');
    }
    const okByWord = Object.fromEntries(ids.map((id) => [id, true]));
    qs.forEach((qq, i) => { if (given[i] !== qq.answer) okByWord[qq.wordId] = false; });
    const score = qs.reduce((n, qq, i) => n + (given[i] === qq.answer ? 1 : 0), 0);
    const result = {
      score, total: qs.length, correct: qs.map((qq) => qq.answer), answers: given,
      perWord: ids.map((id) => ({ id, en: WORD_BY_ID.get(id).en, ar: WORD_BY_ID.get(id).ar, correct: okByWord[id] })),
    };
    tx(db, () => {
      for (const id of ids) {
        // Both questions right → see it again tomorrow. Any mistake → it comes back in today's review.
        addCard(userId, id, 'set', today, schedule(newCard(), okByWord[id], today));
        q.log.run(userId, id, today, okByWord[id] ? 1 : 0, 'set_quiz');
      }
      q.finishSet.run(today, JSON.stringify(result), set.id);
    });
    res.json({ result, summary: summary(userId, today) });
  });

  /** Due words, weakest first, each with one question (answers are checked on the server). */
  app.get('/api/words/review', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.query.today);
    syncLegacy(userId, today);
    const due = q.cards.all(userId).filter((c) => c.due_date <= today)
      .sort((a, b) => (a.last_result === 0 ? 0 : 1) - (b.last_result === 0 ? 0 : 1) || a.due_date.localeCompare(b.due_date) || a.ease - b.ease);
    const items = due.slice(0, REVIEW_LIMIT).map((c) => {
      const n = c.correct_count + c.wrong_count;
      return hideAnswer(makeQuestion(WORD_BY_ID.get(c.word_id), QTYPES[n % QTYPES.length], `${today}#${n}`));
    });
    res.json({ items, dueTotal: due.length });
  });

  app.post('/api/words/review', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.body?.today);
    const { wordId, type, seed } = parseQid(req.body?.qid);
    const w = WORD_BY_ID.get(wordId);
    if (!w || !q.card.get(userId, wordId)) throw new HttpError(404, 'word_not_in_notebook');
    const qq = makeQuestion(w, type, seed);
    const given = req.body?.answer;
    if (!Number.isInteger(given) || given < 0 || given >= qq.options.length) throw new HttpError(400, 'invalid_answer');
    const correct = given === qq.answer;
    const card = answer(userId, wordId, correct, today, 'review');
    // A wrong answer is asked again later in the same session with a different question.
    const retry = correct ? null : hideAnswer(makeQuestion(w, QTYPES[(QTYPES.indexOf(qq.type) + 1) % QTYPES.length], `${seed}r`));
    res.json({ correct, answer: qq.answer, word: cardDto({ ...q.card.get(userId, wordId) }, today), retry, status: statusOf(card, today) });
  });

  app.get('/api/words/notebook', auth, (req, res) => {
    const userId = req.user.id;
    const today = localDate(req.query.today);
    syncLegacy(userId, today);
    const search = String(req.query.q || '').trim().toLowerCase();
    const topic = String(req.query.topic || '');
    const status = String(req.query.status || 'all');
    const matches = (w) => !search || w.en.toLowerCase().includes(search) || w.ar.includes(search) || w.say.includes(search);
    let cards = q.cards.all(userId).map((r) => cardDto(r, today));
    const counts = { all: cards.length, learning: 0, forgotten: 0, mastered: 0, due: 0, favorites: 0 };
    for (const c of cards) {
      if (c.state.status === 'forgotten') counts.forgotten++;
      else if (c.state.status === 'mastered') counts.mastered++;
      else counts.learning++;
      if (c.state.dueToday) counts.due++;
      if (c.state.favorite) counts.favorites++;
    }
    cards = cards.filter((c) => matches(c) && (!topic || c.topic === topic) && (
      status === 'all'
      || (status === 'favorites' && c.state.favorite)
      || (status === 'due' && c.state.dueToday)
      || (status === 'learning' && !['forgotten', 'mastered'].includes(c.state.status))
      || c.state.status === status));
    cards.sort((a, b) => (b.state.addedDate || '').localeCompare(a.state.addedDate || '') || a.en.localeCompare(b.en));
    const learnedIds = new Set(q.cards.all(userId).map((r) => r.word_id));
    const upcoming = search ? WORDS.filter((w) => !learnedIds.has(w.id) && matches(w) && (!topic || w.topic === topic)).slice(0, 10) : [];
    res.json({ words: cards, counts, upcoming });
  });

  app.get('/api/words/word/:id', auth, (req, res) => {
    const w = WORD_BY_ID.get(req.params.id);
    if (!w) throw new HttpError(404, 'word_not_found');
    const today = localDate(req.query.today);
    const row = q.card.get(req.user.id, w.id);
    res.json({ word: row ? cardDto(row, today) : { ...w, posLabel: POS[w.pos], state: null }, history: row ? q.history.all(req.user.id, w.id) : [] });
  });

  app.post('/api/words/word/:id/favorite', auth, (req, res) => {
    const w = WORD_BY_ID.get(req.params.id);
    if (!w || !q.card.get(req.user.id, w.id)) throw new HttpError(404, 'word_not_in_notebook');
    q.fav.run(req.body?.favorite ? 1 : 0, req.user.id, w.id);
    res.json({ favorite: Boolean(req.body?.favorite) });
  });

  // ---------- hooks for other modules ----------
  return {
    summary,
    count(userId, today) { syncLegacy(userId, today); return q.count.get(userId).n; },
    /** Notebook state of some words (career section). */
    states(userId, ids, today) {
      const out = {};
      for (const id of ids) { const r = q.card.get(userId, id); out[id] = r ? { status: statusOf(r, today), dueToday: r.due_date <= today } : null; }
      return out;
    },
    /** Words finished in a daily lesson join the notebook (first review tomorrow). */
    addLearned(userId, enList, today) {
      for (const en of enList) {
        const w = WORD_BY_EN.get(en.toLowerCase());
        if (w) addCard(userId, w.id, 'lesson', today, schedule(newCard(), true, today));
      }
    },
    /** Add one bank word to the notebook (e.g. a keyword from a video). Returns false if it was already there. */
    addWord(userId, wordId, today, source = 'video') {
      if (!WORD_BY_ID.get(wordId) || q.card.get(userId, wordId)) return false;
      addCard(userId, wordId, source, today, { ...newCard(), due_date: today });
      return true;
    },
    /** Words missed in an exam come back in today's review. */
    markDue(userId, wordIds, today) {
      const st = db.prepare('UPDATE user_words SET due_date = ? WHERE user_id = ? AND word_id = ? AND due_date > ?');
      for (const id of wordIds) st.run(today, userId, id, today);
    },
    /** Answers from the daily lesson's review activity also feed spaced repetition. */
    recordByEn(userId, en, correct, today) {
      const w = WORD_BY_EN.get(String(en).toLowerCase());
      if (w) answer(userId, w.id, correct, today, 'lesson_review');
    },
  };
}
