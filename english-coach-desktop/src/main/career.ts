/**
 * Phase 7 — professional English (career section).
 *  - field tracks (general / tech / customer / health): specialised words → personal notebook + spaced repetition,
 *    workplace terms, a model dialogue and a quiz;
 *  - communication units for every job (colleagues, meetings, problems, questions, phone, interviews, customers, emails):
 *    key phrases, a model dialogue, a quiz (graded here) and an AI voice role-play;
 *  - email writing with rule-based checks (always) + Claude feedback (when a key is set).
 * Everything is saved per user in career_progress / career_writing.
 */
import type { DB } from './db';
import { AppError } from './store';
import { TRACKS, UNITS, trackById, unitById, type Track, type Unit, type WritingTask } from './data/professional';
import { WORD_BY_ID, slug } from './data/wordBank';
import { seededShuffle } from './data/course';
import { scenarioById } from './tutor/scenarios';
import { aiErrorCode } from './tutor/tutor';
import type { CareerOverview, CareerProgress, CareerQuizItem, CareerQuizResult, CareerSummary, TrackDetail, UnitDetail, Writing, WritingAI, WritingCheck, WordState } from '../shared/career';

export const UNIT_PASS = 70; // % to complete a unit or track quiz (and an email)
const MAX_EMAIL = 2000;

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
type FullItem = CareerQuizItem & { answer: number };

/** "Meaning" question for a phrase: its Arabic among Arabic meanings of other phrases of the same list. */
function phraseQuestion(list: { en: string; ar: string }[], i: number, seed: string): Omit<FullItem, 'idx'> {
  const x = list[i];
  const others = seededShuffle(list.filter((_, k) => k !== i).map((o) => o.ar), hash(`${seed}|${x.en}`)).slice(0, 3);
  const options = seededShuffle([x.ar, ...others], hash(`${seed}|${x.en}|o`));
  return { kind: 'phrase', prompt: { en: x.en }, audio: x.en, options, answer: options.indexOf(x.ar) };
}
/** Quiz for a unit: dialogue comprehension + every key phrase. Deterministic, so it can be re-checked here. */
export function unitQuiz(unit: Unit): FullItem[] {
  const comp = unit.questions.map((qq) => ({ kind: 'dialogue' as const, prompt: qq.prompt, options: qq.options, answer: qq.answer }));
  const phr = unit.phrases.map((_, i) => phraseQuestion(unit.phrases, i, unit.id));
  return [...comp, ...phr].map((qq, idx) => ({ idx, ...qq }));
}
/** Quiz for a field track: workplace terms + 6 of the specialised words (English → Arabic). */
export function trackQuiz(track: Track): FullItem[] {
  const terms = track.terms.map((_, i) => phraseQuestion(track.terms, i, track.id));
  const wordList = track.words.map((w) => ({ en: w[0], ar: w[1] }));
  const words = seededShuffle(wordList.map((_, i) => i), hash(`${track.id}|w`)).slice(0, 6).map((i) => phraseQuestion(wordList, i, `${track.id}w`));
  return seededShuffle([...terms, ...words], hash(`${track.id}|order`)).map((qq, idx) => ({ ...qq, idx }));
}
const hideAnswer = ({ answer: _a, ...qq }: FullItem): CareerQuizItem => qq;

/** Rule-based checks for a work email (no AI needed). Returns checks + score 0-100. */
export function checkEmail(text: string, task: WritingTask): { checks: WritingCheck[]; score: number } {
  const t = String(text || '').trim();
  const lines = t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const words = t.match(/[A-Za-z']+/g) || [];
  const lower = t.toLowerCase();
  const sentences = t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((x) => /[a-z]/i.test(x));
  const capitalised = sentences.filter((x) => /^[^a-z]*[A-Z0-9]/.test(x)).length;
  const checks: (WritingCheck & { weight: number })[] = [
    { id: 'greeting', ok: /^(dear|hi|hello|good (morning|afternoon|evening))\b/i.test(lines[0] || ''), weight: 15 },
    { id: 'closing', ok: /(best regards|kind regards|regards|best wishes|sincerely|thank you|thanks)[\s\S]{0,60}$/i.test(t), weight: 15 },
    { id: 'polite', ok: /\b(please|could you|can you|would you|thank)/i.test(t), weight: 15 },
    { id: 'keywords', ok: task.keywords.every((k) => lower.includes(k)), weight: 25, missing: task.keywords.filter((k) => !lower.includes(k)) },
    { id: 'length', ok: words.length >= 20 && words.length <= 160, weight: 15, words: words.length },
    { id: 'capitals', ok: sentences.length > 0 && capitalised / sentences.length >= 0.8 && !/(^|[\s,.])i([\s'’]|$)/.test(t), weight: 15 },
  ];
  const score = checks.reduce((n, c) => n + (c.ok ? c.weight : 0), 0);
  return { checks: checks.map(({ weight: _w, ...c }) => c), score };
}

type ProgRow = { item_type: string; item_id: string; attempts: number; last_score: number | null; best_score: number | null; total: number | null; completed: number; last_date: string | null };
type WritingRow = { id: number; task_id: string; text: string; checks: string; ai: string | null; score: number; created_date: string };
type AIish = { enabled: boolean; writing?(a: { task: string; text: string }): Promise<{ output: any }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

export function createCareer(db: DB, o: {
  today: () => string; getAI: () => AIish; speechMode: () => 'azure' | 'local';
  addWord: (userId: number, wordId: string) => boolean; states: (userId: number, ids: string[]) => Record<string, WordState>;
}) {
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
  const j = <T>(s: string | null): T | null => (s ? JSON.parse(s) as T : null);
  const currentTrack = (userId: number) => trackById((q.track.get(userId) as { career_track?: string } | undefined)?.career_track || 'general');
  const progressMap = (userId: number) => Object.fromEntries((q.progress.all(userId) as unknown as ProgRow[]).map((r) => [`${r.item_type}:${r.item_id}`, r]));
  const progDto = (r: ProgRow | undefined, total: number): CareerProgress => (r
    ? { attempts: r.attempts, lastScore: r.last_score, bestScore: r.best_score, total: r.total ?? total, completed: Boolean(r.completed), lastDate: r.last_date }
    : { attempts: 0, lastScore: null, bestScore: null, total, completed: false, lastDate: null });
  const wordIds = (t: Track) => t.words.map((w) => slug(w[0]));
  const writingsOf = (userId: number) => q.writings.all(userId) as unknown as WritingRow[];
  const writingsDone = (userId: number) => new Set(writingsOf(userId).filter((w) => w.score >= UNIT_PASS).map((w) => w.task_id));
  const writingDto = (w: WritingRow): Writing => ({ id: w.id, taskId: w.task_id, text: w.text, checks: j<WritingCheck[]>(w.checks) ?? [], ai: j<WritingAI>(w.ai), score: w.score, date: w.created_date });
  const findTrack = (id: unknown) => { const t = TRACKS.find((x) => x.id === id); if (!t) throw new AppError('track_not_found'); return t; };
  const findUnit = (id: unknown) => { const u = unitById(id); if (!u) throw new AppError('unit_not_found'); return u; };

  function summary(userId: number): CareerSummary {
    const t = currentTrack(userId);
    const prog = progressMap(userId);
    const st = o.states(userId, wordIds(t));
    const next = UNITS.find((u) => !prog[`unit:${u.id}`]?.completed) || null;
    return {
      track: { id: t.id, icon: t.icon, title: t.title },
      unitsDone: UNITS.filter((u) => prog[`unit:${u.id}`]?.completed).length, unitsTotal: UNITS.length,
      trackWordsSaved: Object.values(st).filter(Boolean).length, trackWordsTotal: t.words.length,
      trackQuizDone: Boolean(prog[`track:${t.id}`]?.completed),
      next: next ? { id: next.id, icon: next.icon, title: next.title } : null,
    };
  }

  function overview(userId: number): CareerOverview {
    const prog = progressMap(userId);
    const tutorCounts = Object.fromEntries((q.tutorCount.all(userId) as { scenario: string; n: number }[]).map((r) => [r.scenario, r.n]));
    const done = writingsDone(userId);
    return {
      current: currentTrack(userId).id, ai: o.getAI().enabled, speech: o.speechMode(),
      tracks: TRACKS.map((t) => {
        const st = o.states(userId, wordIds(t));
        return { id: t.id, icon: t.icon, title: t.title, description: t.description, wordsTotal: t.words.length, wordsSaved: Object.values(st).filter(Boolean).length, quiz: progDto(prog[`track:${t.id}`], t.terms.length + 6) };
      }),
      units: UNITS.map((u) => ({
        id: u.id, icon: u.icon, title: u.title, goal: u.goal,
        quiz: progDto(prog[`unit:${u.id}`], u.questions.length + u.phrases.length),
        roleplay: u.tutor ? { scenario: u.tutor, practiced: tutorCounts[u.tutor] || 0 } : null,
        writing: u.writingTasks ? { done: u.writingTasks.filter((w) => done.has(w.id)).length, total: u.writingTasks.length } : null,
      })),
      summary: summary(userId),
    };
  }

  function setTrack(userId: number, id: unknown) {
    findTrack(id);
    q.setTrack.run(id as string, userId);
    return { current: id as string };
  }

  function track(userId: number, id: unknown): TrackDetail {
    const t = findTrack(id);
    const ids = wordIds(t);
    const st = o.states(userId, ids);
    return {
      track: { id: t.id, icon: t.icon, title: t.title, description: t.description, terms: t.terms, dialogue: t.dialogue, words: ids.map((wid) => ({ ...WORD_BY_ID.get(wid)!, state: st[wid] })) },
      current: currentTrack(userId).id, quiz: trackQuiz(t).map(hideAnswer),
      progress: progDto(q.one.get(userId, 'track', t.id) as unknown as ProgRow | undefined, t.terms.length + 6), speech: o.speechMode(),
    };
  }

  /** Save specialised words to the personal notebook (they then come back in spaced-repetition review). */
  function saveWords(userId: number, id: unknown, wordId?: unknown) {
    const t = findTrack(id);
    const all = wordIds(t);
    const wanted = wordId ? [String(wordId)] : all;
    if (!wanted.every((w) => all.includes(w))) throw new AppError('invalid_word');
    const added = wanted.filter((w) => o.addWord(userId, w));
    return { added: added.length, states: o.states(userId, all) };
  }

  function grade(userId: number, type: 'unit' | 'track', id: string, quiz: FullItem[], given: unknown): CareerQuizResult {
    if (!Array.isArray(given) || given.length !== quiz.length || !given.every((v, i) => Number.isInteger(v) && v >= 0 && v < quiz[i].options.length)) throw new AppError('answer_all_questions');
    const correct = quiz.filter((qq, i) => given[i] === qq.answer).length;
    const score = Math.round((correct / quiz.length) * 100);
    const passed = score >= UNIT_PASS;
    q.save.run(userId, type, id, score, score, quiz.length, passed ? 1 : 0, o.today());
    return { score, correct, total: quiz.length, passed, answers: quiz.map((qq) => qq.answer), progress: progDto(q.one.get(userId, type, id) as unknown as ProgRow, quiz.length) };
  }
  const trackQuizSubmit = (userId: number, id: unknown, answers: unknown) => { const t = findTrack(id); return grade(userId, 'track', t.id, trackQuiz(t), answers); };
  const unitQuizSubmit = (userId: number, id: unknown, answers: unknown) => { const u = findUnit(id); return grade(userId, 'unit', u.id, unitQuiz(u), answers); };

  function unit(userId: number, id: unknown): UnitDetail {
    const u = findUnit(id);
    const sc = u.tutor ? scenarioById(u.tutor) : null;
    const done = writingsDone(userId);
    return {
      unit: {
        id: u.id, icon: u.icon, title: u.title, goal: u.goal, phrases: u.phrases, dialogue: u.dialogue,
        roleplay: sc ? { scenario: sc.id, title: sc.title, goal: sc.goal } : null,
        writingTasks: u.writingTasks?.map((w) => ({ id: w.id, prompt: w.prompt, keywords: w.keywords, done: done.has(w.id) })) ?? null,
      },
      quiz: unitQuiz(u).map(hideAnswer),
      progress: progDto(q.one.get(userId, 'unit', u.id) as unknown as ProgRow | undefined, u.questions.length + u.phrases.length),
      writings: u.writingTasks ? writingsOf(userId).filter((w) => u.writingTasks!.some((x) => x.id === w.task_id)).map(writingDto) : [],
      ai: o.getAI().enabled, speech: o.speechMode(),
    };
  }

  async function write(userId: number, taskId: unknown, rawText: unknown): Promise<{ writing: Writing; passed: boolean; aiError: string | null }> {
    const task = UNITS.flatMap((u) => u.writingTasks || []).find((w) => w.id === taskId);
    if (!task) throw new AppError('invalid_task');
    const text = typeof rawText === 'string' ? rawText.replace(/\r/g, '').trim() : '';
    if (text.length < 10) throw new AppError('email_too_short');
    if (text.length > MAX_EMAIL) throw new AppError('email_too_long');
    const rules = checkEmail(text, task);
    const ai = o.getAI();
    let aiOut: WritingAI | null = null;
    let aiError: string | null = null;
    if (ai.enabled && ai.writing) {
      try {
        const out = (await ai.writing({ task: task.prompt.en, text })).output;
        aiOut = {
          score: Math.max(0, Math.min(100, Math.round(Number(out.score) || 0))), corrected: String(out.corrected).slice(0, 4000),
          feedbackAr: String(out.feedback_ar).slice(0, 1500),
          mistakes: (Array.isArray(out.mistakes) ? out.mistakes : []).slice(0, 4).map((m: { wrong: unknown; right: unknown; explanation_ar: unknown }) => ({ wrong: String(m.wrong).slice(0, 300), right: String(m.right).slice(0, 300), explanationAr: String(m.explanation_ar).slice(0, 500) })),
          usefulPhrase: out.useful_phrase ? { en: String(out.useful_phrase.en).slice(0, 200), ar: String(out.useful_phrase.ar).slice(0, 200) } : null,
        };
      } catch (e) {
        aiError = aiErrorCode(e) ?? 'ai_failed';
      }
    }
    const score = aiOut ? Math.round((rules.score + aiOut.score) / 2) : rules.score;
    const today = o.today();
    const r = q.insertWriting.run(userId, task.id, text, JSON.stringify(rules.checks), aiOut ? JSON.stringify(aiOut) : null, score, today);
    return { writing: { id: Number(r.lastInsertRowid), taskId: task.id, text, checks: rules.checks, ai: aiOut, score, date: today }, passed: score >= UNIT_PASS, aiError };
  }

  return { overview, setTrack, track, saveWords, trackQuiz: trackQuizSubmit, unit, unitQuiz: unitQuizSubmit, write, summary };
}
export type Career = ReturnType<typeof createCareer>;
