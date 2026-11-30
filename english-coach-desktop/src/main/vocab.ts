/**
 * Phase 3 — vocabulary: daily word sets, quizzes, personal notebook, favourites and spaced repetition.
 *
 * Spaced repetition (a simplified SM-2, like Anki):
 *  - correct: interval 1 day → 3 days → previous × ease (ease grows slowly, max 3.0)
 *  - wrong:   interval 0 (due again TODAY), ease − 0.2 (min 1.3), lapses + 1
 *    → a word you get wrong comes back today, then tomorrow, and keeps shorter intervals afterwards.
 *  - "mastered" = interval ≥ 21 days; "forgotten" = the last answer was wrong.
 */
import type { DB } from './db';
import { AppError } from './store';
import { WORDS, GENERAL_WORDS, WORD_BY_ID, WORD_BY_EN, TOPICS, POS, type BankWord } from './data/wordBank';
import type { Card, CardState, NotebookResult, Question, QuestionType, SetDto, SetResult, VocabSummary, WordDto } from '../shared/words';

export const MASTERED_DAYS = 21;
const START_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const REVIEW_LIMIT = 20;
const QTYPES: QuestionType[] = ['meaning', 'listen', 'reverse', 'gap'];

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- SRS (pure; exported for tests) ----------
export interface SrsCard {
  reps: number; interval_days: number; ease: number; lapses: number; correct_count: number; wrong_count: number;
  last_result: number | null; last_reviewed: string | null; due_date: string | null;
}
export function newCard(): SrsCard {
  return { reps: 0, interval_days: 0, ease: START_EASE, lapses: 0, correct_count: 0, wrong_count: 0, last_result: null, last_reviewed: null, due_date: null };
}
export function schedule(card: SrsCard, correct: boolean, today: string): SrsCard {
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
    if (c.reps > 0) c.lapses += 1;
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
export function statusOf(card: SrsCard, today: string): CardState['status'] {
  if (card.last_result === 0) return 'forgotten';
  if (card.interval_days >= MASTERED_DAYS) return 'mastered';
  if (card.due_date && card.due_date <= today) return 'due';
  return 'learning';
}

// ---------- deterministic questions (the main process re-creates them to check answers) ----------
function hash(str: string): number { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed: string) {
  let a = hash(seed) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(arr: T[], seed: string): T[] {
  const r = rng(seed); const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const core = (en: string) => en.replace(/\.\.\.|\?|\(.*?\)/g, '').trim();
function gapSentence(w: BankWord): string | null {
  const c = core(w.en);
  if (!c) return null;
  const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return re.test(w.example) ? w.example.replace(re, '_____') : null;
}
function distractors(w: BankWord, field: 'ar' | 'en', seed: string, n = 3): string[] {
  const same = WORDS.filter((x) => x.id !== w.id && x.topic === w.topic);
  const rest = WORDS.filter((x) => x.id !== w.id && x.topic !== w.topic);
  const out: string[] = [];
  for (const x of [...shuffle(same, `${seed}s`), ...shuffle(rest, `${seed}r`)]) {
    if (out.length >= n) break;
    const v = field === 'ar' ? x.ar : x.en;
    const mine = field === 'ar' ? w.ar : w.en;
    if (v !== mine && !out.includes(v) && (field !== 'en' || core(x.en) !== core(w.en))) out.push(v);
  }
  return out;
}

export interface FullQuestion extends Question { answer: number }
/** Same (word, type, seed) always gives the same question. */
export function makeQuestion(w: BankWord, type: string, seed: string): FullQuestion {
  let t = (QTYPES.includes(type as QuestionType) ? type : 'meaning') as QuestionType;
  const sentence = t === 'gap' ? gapSentence(w) : null;
  if (t === 'gap' && !sentence) t = 'reverse';
  const field = t === 'meaning' ? 'ar' : 'en';
  const correct = field === 'ar' ? w.ar : t === 'gap' ? core(w.en) : w.en;
  const others = distractors(w, field, `${w.id}|${t}|${seed}`).map((x) => (t === 'gap' ? core(x) : x));
  const options = shuffle([correct, ...others], `${w.id}|${t}|${seed}|o`);
  const q: FullQuestion = { qid: `${w.id}~${t}~${seed}`, type: t, wordId: w.id, options, answer: options.indexOf(correct) };
  if (t === 'meaning') Object.assign(q, { word: w.en, ipa: w.ipa, audio: w.en });
  if (t === 'listen') Object.assign(q, { audio: w.en });
  if (t === 'reverse') Object.assign(q, { ar: w.ar });
  if (t === 'gap') Object.assign(q, { sentence, hint: w.exampleAr });
  return q;
}
export const hideAnswer = ({ answer: _a, ...q }: FullQuestion): Question => q;
export function parseQid(qid: unknown) {
  const [wordId, type, ...rest] = String(qid ?? '').split('~');
  return { wordId, type, seed: rest.join('~') };
}
/** Two questions per word, mixed order. */
export function setQuiz(setId: number, ids: string[]): FullQuestion[] {
  const qs = ids.flatMap((id, i) => {
    const w = WORD_BY_ID.get(id)!;
    return [makeQuestion(w, i % 2 ? 'listen' : 'meaning', `set${setId}`), makeQuestion(w, i % 2 ? 'reverse' : 'gap', `set${setId}`)];
  });
  return shuffle(qs, `set${setId}|order`);
}

type CardRow = SrsCard & { user_id: number; word_id: string; source: string; added_date: string; favorite: number; due_date: string };
type SetRow = { id: number; set_no: number; created_date: string; word_ids: string; status: string; completed_date: string | null; quiz_result: string | null };

export function createVocab(db: DB, o: { today: () => string; getWordsCap?: (userId: number) => number | null }) {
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
    legacy: db.prepare('SELECT word FROM learned_words WHERE user_id = ?'),
  };
  const cardsOf = (userId: number) => q.cards.all(userId) as unknown as CardRow[];
  const tx = <T>(fn: () => T): T => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  function addCard(userId: number, wordId: string, source: string, today: string, card?: SrsCard) {
    const c = card ?? newCard();
    q.insertCard.run(userId, wordId, source, today, c.reps, c.interval_days, c.ease, c.lapses, c.correct_count, c.wrong_count, c.last_result, c.last_reviewed, c.due_date ?? today);
  }
  function answer(userId: number, wordId: string, correct: boolean, today: string, kind: string) {
    const row = q.card.get(userId, wordId) as unknown as CardRow | undefined;
    if (!row) return null;
    const n = schedule(row, correct, today);
    q.saveCard.run(n.reps, n.interval_days, n.ease, n.lapses, n.correct_count, n.wrong_count, n.last_result, n.last_reviewed, n.due_date, userId, wordId);
    q.log.run(userId, wordId, today, correct ? 1 : 0, kind);
    return n;
  }
  /** Words finished in daily lessons (learned_words) join the notebook, first review tomorrow. */
  function syncLessons(userId: number, today: string) {
    const have = new Set(cardsOf(userId).map((r) => r.word_id));
    for (const r of q.legacy.all(userId) as { word: string }[]) {
      const w = WORD_BY_EN.get(r.word.toLowerCase());
      if (w && !have.has(w.id)) { addCard(userId, w.id, 'lesson', today, schedule(newCard(), true, today)); have.add(w.id); }
    }
  }
  const wordDto = (w: BankWord): WordDto => ({ ...w, posLabel: POS[w.pos] });
  function cardDto(row: CardRow, today: string): Card {
    const w = WORD_BY_ID.get(row.word_id)!;
    return {
      ...wordDto(w),
      state: {
        status: statusOf(row, today), favorite: Boolean(row.favorite), source: row.source, addedDate: row.added_date,
        dueDate: row.due_date, intervalDays: row.interval_days, reps: row.reps, lapses: row.lapses, ease: row.ease,
        correct: row.correct_count, wrong: row.wrong_count, lastResult: row.last_result, lastReviewed: row.last_reviewed, dueToday: row.due_date <= today,
      },
    };
  }
  const ownSetting = (userId: number) => (q.perDay.get(userId) as { words_per_day: number } | undefined)?.words_per_day ?? 6;
  /** The smart coach lowers new words per day while the learner is forgetting words (more review, fewer new words). */
  const wordsPerDay = (userId: number) => { const cap = o.getWordsCap?.(userId) ?? null; return cap ? Math.min(ownSetting(userId), cap) : ownSetting(userId); };

  function summary(userId: number): VocabSummary {
    const today = o.today();
    syncLessons(userId, today);
    const cards = cardsOf(userId);
    const counts = { learned: cards.length, mastered: 0, forgotten: 0, learning: 0, dueToday: 0, favorites: 0 };
    const byTopic: Record<string, number> = Object.fromEntries(TOPICS.map((t) => [t.id, 0]));
    for (const c of cards) {
      const st = statusOf(c, today);
      if (st === 'mastered') counts.mastered++; else if (st === 'forgotten') counts.forgotten++; else counts.learning++;
      if (c.due_date <= today) counts.dueToday++;
      if (c.favorite) counts.favorites++;
      byTopic[WORD_BY_ID.get(c.word_id)!.topic]++;
    }
    const last = q.lastSet.get(userId) as unknown as SetRow | undefined;
    let todaySet: VocabSummary['todaySet'] = { status: 'new', count: wordsPerDay(userId) };
    if (last && last.status === 'learning') todaySet = { status: 'learning', id: last.id, setNo: last.set_no, count: JSON.parse(last.word_ids).length };
    else if (last && last.completed_date === today) todaySet = { status: 'done', id: last.id, setNo: last.set_no, count: JSON.parse(last.word_ids).length };
    const have = new Set(cards.map((c) => c.word_id));
    const remaining = GENERAL_WORDS.filter((w) => !have.has(w.id)).length;
    if (todaySet.status === 'new' && remaining === 0) todaySet = { status: 'bank_finished', count: 0 };
    return {
      ...counts, bankTotal: GENERAL_WORDS.length, remaining, wordsPerDay: ownSetting(userId), wordsToday: wordsPerDay(userId), todaySet,
      topics: TOPICS.map((t) => ({ ...t, learned: byTopic[t.id], total: WORDS.filter((w) => w.topic === t.id).length })),
    };
  }

  function setDto(set: SetRow): SetDto {
    const ids: string[] = JSON.parse(set.word_ids);
    return {
      id: set.id, setNo: set.set_no, status: set.status as SetDto['status'], createdDate: set.created_date, completedDate: set.completed_date,
      words: ids.map((id) => wordDto(WORD_BY_ID.get(id)!)), result: set.quiz_result ? JSON.parse(set.quiz_result) : null,
      topic: TOPICS.find((t) => t.id === WORD_BY_ID.get(ids[0])!.topic)!,
    };
  }

  function setWordsPerDay(userId: number, n: unknown) {
    if (!Number.isInteger(n) || (n as number) < 5 || (n as number) > 8) throw new AppError('invalid_words_per_day');
    db.prepare('UPDATE profiles SET words_per_day = ? WHERE user_id = ?').run(n as number, userId);
    return summary(userId);
  }

  /** Continue an unfinished set or create today's (one new set per day). */
  function todaySet(userId: number): { set: SetDto; doneToday: boolean } {
    const today = o.today();
    syncLessons(userId, today);
    const last = q.lastSet.get(userId) as unknown as SetRow | undefined;
    if (last && last.status === 'learning') return { set: setDto(last), doneToday: false };
    if (last && last.completed_date === today) return { set: setDto(last), doneToday: true };
    const have = new Set(cardsOf(userId).map((r) => r.word_id));
    const ids = GENERAL_WORDS.filter((w) => !have.has(w.id)).slice(0, wordsPerDay(userId)).map((w) => w.id);
    if (!ids.length) throw new AppError('bank_finished');
    const { lastInsertRowid } = q.insertSet.run(userId, (last?.set_no ?? 0) + 1, today, JSON.stringify(ids));
    return { set: setDto(q.set.get(Number(lastInsertRowid), userId) as unknown as SetRow), doneToday: false };
  }

  function getSet(userId: number, id: unknown): SetRow {
    const set = q.set.get(Number(id), userId) as unknown as SetRow | undefined;
    if (!set) throw new AppError('set_not_found');
    return set;
  }
  function quiz(userId: number, id: unknown): Question[] {
    const set = getSet(userId, id);
    if (set.status !== 'learning') throw new AppError('set_already_completed');
    return setQuiz(set.id, JSON.parse(set.word_ids)).map(hideAnswer);
  }

  function submitQuiz(userId: number, id: unknown, given: unknown): { result: SetResult; summary: VocabSummary } {
    const today = o.today();
    const set = getSet(userId, id);
    if (set.status !== 'learning') throw new AppError('set_already_completed');
    const ids: string[] = JSON.parse(set.word_ids);
    const qs = setQuiz(set.id, ids);
    if (!Array.isArray(given) || given.length !== qs.length || !given.every((v, i) => Number.isInteger(v) && v >= 0 && v < qs[i].options.length)) throw new AppError('answer_all_questions');
    const ok: Record<string, boolean> = Object.fromEntries(ids.map((x) => [x, true]));
    qs.forEach((qq, i) => { if (given[i] !== qq.answer) ok[qq.wordId] = false; });
    const result: SetResult = {
      score: qs.reduce((n, qq, i) => n + (given[i] === qq.answer ? 1 : 0), 0), total: qs.length, correct: qs.map((x) => x.answer), answers: given as number[],
      perWord: ids.map((x) => ({ id: x, en: WORD_BY_ID.get(x)!.en, ar: WORD_BY_ID.get(x)!.ar, correct: ok[x] })),
    };
    tx(() => {
      for (const x of ids) {
        // both questions right → see it again tomorrow; any mistake → back in today's review
        addCard(userId, x, 'set', today, schedule(newCard(), ok[x], today));
        q.log.run(userId, x, today, ok[x] ? 1 : 0, 'set_quiz');
      }
      q.finishSet.run(today, JSON.stringify(result), set.id);
      db.prepare('DELETE FROM user_drafts WHERE user_id = ? AND key = ?').run(userId, `set:${set.id}`);
    });
    return { result, summary: summary(userId) };
  }

  /** Due words, weakest first, one question each. */
  function review(userId: number): { items: Question[]; dueTotal: number } {
    const today = o.today();
    syncLessons(userId, today);
    const due = cardsOf(userId).filter((c) => c.due_date <= today)
      .sort((a, b) => (a.last_result === 0 ? 0 : 1) - (b.last_result === 0 ? 0 : 1) || a.due_date.localeCompare(b.due_date) || a.ease - b.ease);
    return {
      items: due.slice(0, REVIEW_LIMIT).map((c) => { const n = c.correct_count + c.wrong_count; return hideAnswer(makeQuestion(WORD_BY_ID.get(c.word_id)!, QTYPES[n % QTYPES.length], `${today}#${n}`)); }),
      dueTotal: due.length,
    };
  }

  function answerReview(userId: number, qid: unknown, given: unknown) {
    const today = o.today();
    const { wordId, type, seed } = parseQid(qid);
    const w = WORD_BY_ID.get(wordId);
    if (!w || !q.card.get(userId, wordId)) throw new AppError('word_not_in_notebook');
    const qq = makeQuestion(w, type, seed);
    if (!Number.isInteger(given) || (given as number) < 0 || (given as number) >= qq.options.length) throw new AppError('invalid_answer');
    const correct = given === qq.answer;
    const card = answer(userId, wordId, correct, today, 'review')!;
    // a wrong answer is asked again later in the same session with another question type
    const retry = correct ? null : hideAnswer(makeQuestion(w, QTYPES[(QTYPES.indexOf(qq.type) + 1) % QTYPES.length], `${seed}r`));
    return { correct, answer: qq.answer, word: cardDto(q.card.get(userId, wordId) as unknown as CardRow, today), retry, status: statusOf(card, today) };
  }

  function notebook(userId: number, f: unknown): NotebookResult {
    const today = o.today();
    syncLessons(userId, today);
    const o2 = (f ?? {}) as { q?: unknown; topic?: unknown; status?: unknown };
    const search = String(o2.q ?? '').trim().toLowerCase().slice(0, 60);
    const topic = String(o2.topic ?? '');
    const status = String(o2.status ?? 'all');
    const matches = (w: BankWord) => !search || w.en.toLowerCase().includes(search) || w.ar.includes(search) || w.say.includes(search);
    const all = cardsOf(userId).map((r) => cardDto(r, today));
    const counts = { all: all.length, learning: 0, forgotten: 0, mastered: 0, due: 0, favorites: 0 };
    for (const c of all) {
      if (c.state.status === 'forgotten') counts.forgotten++; else if (c.state.status === 'mastered') counts.mastered++; else counts.learning++;
      if (c.state.dueToday) counts.due++;
      if (c.state.favorite) counts.favorites++;
    }
    const words = all.filter((c) => matches(c) && (!topic || c.topic === topic) && (
      status === 'all' || (status === 'favorites' && c.state.favorite) || (status === 'due' && c.state.dueToday)
      || (status === 'learning' && !['forgotten', 'mastered'].includes(c.state.status)) || c.state.status === status))
      .sort((a, b) => (b.state.addedDate || '').localeCompare(a.state.addedDate || '') || a.en.localeCompare(b.en));
    const have = new Set(all.map((c) => c.id));
    const upcoming = search ? WORDS.filter((w) => !have.has(w.id) && matches(w) && (!topic || w.topic === topic)).slice(0, 10).map(wordDto) : [];
    return { words, counts, upcoming, topics: TOPICS };
  }

  function word(userId: number, id: unknown) {
    const w = WORD_BY_ID.get(String(id));
    if (!w) throw new AppError('word_not_found');
    const row = q.card.get(userId, w.id) as unknown as CardRow | undefined;
    return { word: row ? cardDto(row, o.today()) : { ...wordDto(w), state: null }, history: row ? (q.history.all(userId, w.id) as { study_date: string; correct: number; kind: string }[]) : [] };
  }
  function favorite(userId: number, id: unknown, on: unknown) {
    const w = WORD_BY_ID.get(String(id));
    if (!w || !q.card.get(userId, w.id)) throw new AppError('word_not_in_notebook');
    q.fav.run(on === true ? 1 : 0, userId, w.id);
    return on === true;
  }

  // ---------- per-user drafts (word-set flow) ----------
  const DRAFT_KEY = /^[a-z0-9:_-]{1,60}$/;
  function getDraft(userId: number, key: unknown): Record<string, unknown> | null {
    if (typeof key !== 'string' || !DRAFT_KEY.test(key)) throw new AppError('invalid_draft');
    const r = db.prepare('SELECT data FROM user_drafts WHERE user_id = ? AND key = ?').get(userId, key) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : null;
  }
  function saveDraft(userId: number, key: unknown, data: unknown) {
    if (typeof key !== 'string' || !DRAFT_KEY.test(key) || !data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('invalid_draft');
    const json = JSON.stringify(data);
    if (json.length > 20_000) throw new AppError('invalid_draft');
    db.prepare(`INSERT INTO user_drafts (user_id, key, data) VALUES (?, ?, ?)
      ON CONFLICT(user_id, key) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`).run(userId, key, json);
  }

  return {
    /** Add one bank word to the notebook (e.g. a video keyword); false if it was already there. */
    addWord(userId: number, wordId: string, source = 'video') {
      if (!WORD_BY_ID.get(wordId) || q.card.get(userId, wordId)) return false;
      addCard(userId, wordId, source, o.today(), { ...newCard(), due_date: o.today() });
      return true;
    },
    inNotebook: (userId: number, wordId: string) => Boolean(q.card.get(userId, wordId)),
    /** Notebook state of some words (career section). */
    states(userId: number, ids: string[]): Record<string, { status: CardState['status']; dueToday: boolean } | null> {
      const today = o.today();
      return Object.fromEntries(ids.map((id) => { const r = q.card.get(userId, id) as unknown as CardRow | undefined; return [id, r ? { status: statusOf(r, today), dueToday: r.due_date <= today } : null]; }));
    },
    getDraft, saveDraft,
    summary, setWordsPerDay, todaySet, set: (u: number, id: unknown) => setDto(getSet(u, id)), quiz, submitQuiz, review, answerReview, notebook, word, favorite,
    count(userId: number) { syncLessons(userId, o.today()); return Number((q.count.get(userId) as { n: number }).n); },
    /** Daily-lesson review answers also feed spaced repetition. */
    recordByEn(userId: number, en: string, correct: boolean) {
      const w = WORD_BY_EN.get(String(en).toLowerCase());
      if (w) { syncLessons(userId, o.today()); answer(userId, w.id, correct, o.today(), 'lesson_review'); }
    },
  };
}

export type Vocab = ReturnType<typeof createVocab>;
