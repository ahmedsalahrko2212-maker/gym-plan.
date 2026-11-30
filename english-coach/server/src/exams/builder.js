/**
 * Builds weekly / monthly exams from what the learner actually studied:
 * words in the notebook, completed daily lessons, watched videos. Falls back to level-appropriate
 * starter material when there isn't enough yet.
 *
 * Every item keeps its `answer` and `source` on the server; the browser only gets the public part.
 */
import { WORDS, WORD_BY_ID } from '../data/wordBank.js';
import { getDay, COURSE_DAYS } from '../data/starterCourse.js';
import { VIDEOS } from '../data/videos.js';
import { makeQuestion } from '../vocab.js';

export const SKILLS = ['listening', 'vocabulary', 'sentences', 'conversation', 'pronunciation', 'expressions'];
export const COUNTS = {
  weekly: { listening: 5, vocabulary: 6, sentences: 5, conversation: 4, pronunciation: 3, expressions: 4 },
  monthly: { listening: 8, vocabulary: 10, sentences: 8, conversation: 6, pronunciation: 5, expressions: 6 },
};

// ---------- deterministic randomness ----------
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = hash(String(seed)) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(arr, seed) {
  const r = rng(seed); const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** first option correct → shuffled options + answer index */
function mc(correct, distractors, seed) {
  const options = shuffle([correct, ...distractors.slice(0, 3)], seed);
  return { options, answer: options.indexOf(correct) };
}
// keeps letters of every script (Arabic options must not all normalise to '')
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim();
function pickDistractors(pool, correct, key, seed, n = 3) {
  const out = [];
  for (const x of shuffle(pool, seed)) {
    const v = x[key];
    if (out.length >= n) break;
    if (!v || norm(v) === norm(correct) || out.some((o) => norm(o) === norm(v))) continue;
    out.push(v);
  }
  return out;
}

// ---------- content pools ----------
const clean = (s) => s.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
const shortEnough = (s, max = 70) => s.length >= 6 && s.length <= max && /[a-z]/i.test(s);

/** Sentences with Arabic translations, tagged with the lesson / video they come from. */
export function sentencePool({ completedDays, watchedVideos, wordIds }) {
  const pool = [];
  const days = completedDays.length ? completedDays : [1, 2];
  for (const n of days) {
    const d = getDay(n);
    for (const l of [...d.listening.lines, ...d.video.scenes]) {
      if (shortEnough(l.en)) pool.push({ en: clean(l.en), ar: l.ar, source: { type: 'day', day: n } });
    }
  }
  for (const id of watchedVideos) {
    const v = VIDEOS.find((x) => x.id === id);
    if (!v) continue;
    for (const c of v.cues) if (shortEnough(c.en, 60) && !c.en.includes('...')) pool.push({ en: clean(c.en), ar: c.ar, source: { type: 'video', id: v.id, title: v.title } });
  }
  for (const id of wordIds) {
    const w = WORD_BY_ID.get(id);
    if (w && shortEnough(w.example)) pool.push({ en: w.example, ar: w.exampleAr, source: { type: 'word', id: w.id } });
  }
  // de-duplicate by English text
  const seen = new Set();
  return pool.filter((x) => { const k = norm(x.en); if (seen.has(k)) return false; seen.add(k); return true; });
}

function conversationPool(completedDays, firstName) {
  const days = completedDays.length ? completedDays : [1, 2];
  const all = [];
  for (let n = 1; n <= COURSE_DAYS; n++) {
    for (const t of getDay(n).conversation.turns) {
      all.push({ coach: t.coach, coachAr: t.coachAr, reply: t.reply.replaceAll('{name}', firstName).split(' / ')[0], accept: t.accept, day: n, studied: days.includes(n) });
    }
  }
  return all;
}

const EXPRESSION_POS = new Set(['phr', 'q', 'int']);
function expressionPool(wordIds) {
  const learned = new Set(wordIds);
  return WORDS.filter((w) => EXPRESSION_POS.has(w.pos) && !w.situation.ar.toLowerCase().includes(w.en.toLowerCase().replace(/\?$/, '')))
    .map((w) => ({ ...w, studied: learned.has(w.id) }));
}

// ---------- item builders ----------
function vocabularyItems(ctx, n, seed) {
  const learned = ctx.words; // [{id, wrong, added}] newest first
  const recent = learned.filter((w) => !ctx.sinceDate || w.added >= ctx.sinceDate);
  let ids = shuffle([...recent, ...learned].map((w) => w.id).filter((v, i, a) => a.indexOf(v) === i), `${seed}v`);
  // weak words first
  const wrong = new Map(learned.map((w) => [w.id, w.wrong]));
  ids.sort((a, b) => (wrong.get(b) || 0) - (wrong.get(a) || 0));
  if (ids.length < n) ids = [...ids, ...WORDS.filter((w) => !ids.includes(w.id)).slice(0, n - ids.length).map((w) => w.id)];
  const types = ['meaning', 'reverse', 'gap', 'listen'];
  return ids.slice(0, n).map((id, i) => {
    const q = makeQuestion(WORD_BY_ID.get(id), types[i % types.length], `${seed}#${i}`);
    return { skill: 'vocabulary', kind: `word_${q.type}`, word: q.word, ipa: q.ipa, audio: q.audio, ar: q.ar, sentence: q.sentence, hint: q.hint, options: q.options, answer: q.answer, source: { type: 'word', id } };
  });
}

function listeningItems(pool, n, seed) {
  return shuffle(pool, `${seed}l`).slice(0, n).map((s, i) => {
    if (i % 2 === 0) {
      return { skill: 'listening', kind: 'listen_meaning', audio: s.en, ...mc(s.ar, pickDistractors(pool, s.ar, 'ar', `${seed}la${i}`).filter((a) => a !== s.ar), `${seed}lm${i}`), source: s.source, en: s.en };
    }
    return { skill: 'listening', kind: 'listen_text', audio: s.en, ...mc(s.en, pickDistractors(pool, s.en, 'en', `${seed}lt${i}`), `${seed}lx${i}`), source: s.source };
  });
}

function sentenceItems(pool, n, seed, avoid) {
  const rest = pool.filter((s) => !avoid.has(norm(s.en)));
  return shuffle(rest.length >= n ? rest : pool, `${seed}s`).slice(0, n).map((s, i) => (i % 2 === 0
    ? { skill: 'sentences', kind: 'read_meaning', text: s.en, ...mc(s.ar, pickDistractors(pool, s.ar, 'ar', `${seed}sa${i}`), `${seed}sm${i}`), source: s.source }
    : { skill: 'sentences', kind: 'ar_to_en', ar: s.ar, ...mc(s.en, pickDistractors(pool, s.en, 'en', `${seed}se${i}`), `${seed}sx${i}`), source: s.source }));
}

function conversationItems(all, n, seed) {
  const studied = all.filter((t) => t.studied);
  const chosen = shuffle(studied.length >= n ? studied : all, `${seed}c`).slice(0, n);
  return chosen.map((t, i) => {
    // distractors: replies from other turns that don't also answer this question
    const bad = all.filter((o) => o.reply !== t.reply && !t.accept.some((a) => ` ${norm(o.reply)} `.includes(` ${norm(a)} `)));
    return { skill: 'conversation', kind: 'reply', text: t.coach, audio: t.coach, coachAr: t.coachAr, ...mc(t.reply, pickDistractors(bad, t.reply, 'reply', `${seed}cd${i}`), `${seed}cm${i}`), source: { type: 'day', day: t.day } };
  });
}

function expressionItems(pool, n, seed) {
  const studied = pool.filter((w) => w.studied);
  const chosen = shuffle(studied.length >= n ? studied : [...studied, ...pool.filter((w) => !w.studied)], `${seed}e`).slice(0, n);
  return chosen.map((w, i) => ({
    skill: 'expressions', kind: 'situation', situation: w.situation,
    ...mc(w.en, pickDistractors(pool, w.en, 'en', `${seed}ed${i}`), `${seed}em${i}`), source: { type: 'word', id: w.id },
  }));
}

function pronunciationItems(pool, exprPool, n, seed) {
  const cands = [
    ...pool.filter((s) => s.en.split(' ').length <= 7 && s.en.split(' ').length >= 2),
    ...exprPool.filter((w) => w.studied).map((w) => ({ en: w.example, ar: w.exampleAr, source: { type: 'word', id: w.id } })).filter((s) => s.en.split(' ').length <= 7),
  ];
  return shuffle(cands, `${seed}p`).slice(0, n).map((s) => ({ skill: 'pronunciation', kind: 'speak', ref: s.en, ar: s.ar, source: s.source }));
}

/** Build all items for one exam. `ctx` = { words, completedDays, watchedVideos, firstName, sinceDate } */
export function buildExam(type, ctx, seed) {
  const counts = COUNTS[type];
  const wordIds = ctx.words.map((w) => w.id);
  const pool = sentencePool({ completedDays: ctx.completedDays, watchedVideos: ctx.watchedVideos, wordIds });
  const listening = listeningItems(pool, counts.listening, seed);
  const used = new Set(listening.map((x) => norm(x.audio)));
  const exprPool = expressionPool(wordIds);
  const items = [
    ...listening,
    ...vocabularyItems(ctx, counts.vocabulary, seed),
    ...sentenceItems(pool, counts.sentences, seed, used),
    ...conversationItems(conversationPool(ctx.completedDays, ctx.firstName), counts.conversation, seed),
    ...pronunciationItems(pool, exprPool, counts.pronunciation, seed),
    ...expressionItems(exprPool, counts.expressions, seed),
  ];
  return items.map((it, idx) => ({ idx, ...it }));
}

/** A focused review for one failed skill: the missed items again (re-shuffled) + fresh items of the same skill. */
export function buildReview(skill, missed, ctx, seed) {
  const again = missed.map((it, i) => {
    if (it.kind === 'speak') return { ...it };
    const correct = it.options[it.answer];
    const options = shuffle(it.options, `${seed}r${i}`);
    return { ...it, options, answer: options.indexOf(correct) };
  });
  const fresh = buildExam('weekly', ctx, `${seed}fresh`).filter((x) => x.skill === skill && !missed.some((m) => (m.audio || m.text || m.ref || m.word) === (x.audio || x.text || x.ref || x.word))).slice(0, 3);
  return [...again, ...fresh].map((it, idx) => ({ ...it, idx }));
}

export function publicItem(it) {
  const { answer, source, en, ...rest } = it;
  return rest;
}

/** Word-level similarity (0-100) between what was recognised and the target sentence. */
export function similarity(said, target) {
  const a = norm(said).split(' ').filter(Boolean);
  const b = norm(target).split(' ').filter(Boolean);
  if (!a.length || !b.length) return 0;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return Math.round((dp[a.length][b.length] / Math.max(a.length, b.length)) * 100);
}
