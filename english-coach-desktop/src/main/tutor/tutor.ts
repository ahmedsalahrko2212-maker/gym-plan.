/**
 * Phase 5 — the AI voice tutor: sessions, turns, the daily 20-minute timer, the end report and the speech proxy.
 * Claude (Anthropic API) is the brain; Azure AI Speech (optional) recognises speech, scores pronunciation and speaks.
 * Keys come from the encrypted store at call time, so a key saved in Settings works immediately.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { DB } from '../db';
import { AppError } from '../store';
import { SCENARIOS, scenarioById } from './scenarios';
import { learnerTurnText, sessionContext, type Pron, type Msg } from './ai';
import { SpeechError } from './speech';
import { WORD_BY_EN } from '../data/wordBank';
import type { TutorSession, TutorStatus, TutorTurn, TutorStats, TutorReportDto } from '../../shared/tutor';

export const DAILY_MINUTES = 20;
const BEAT_CAP_MS = 30_000;
/** USD per million tokens (Anthropic list prices) for the cost estimate shown to the learner. */
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

type AI = {
  enabled: boolean; model: string;
  turn(a: { context: string; history: Msg[]; learnerText: string }): Promise<{ output: any; content: unknown; usage: any; model: string }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  report(a: { context: string; transcript: string; stats: unknown }): Promise<{ output: any; content: unknown; usage: any; model: string }>; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Speech = { enabled: boolean; recognize(wav: Buffer, o?: { referenceText?: string }): Promise<{ text: string; status: string; pronunciation: Pron | null; confidence?: number | null }>; tts(text: string, o?: { slow?: boolean }): Promise<{ audio: Buffer; cached: boolean }> };

/** Map SDK / speech errors to the app's error codes (shown in Arabic/English in the UI). */
export function aiErrorCode(e: unknown): string | null {
  const code = (e as { code?: string })?.code;
  if (code === 'ai_refused' || code === 'ai_bad_output') return code;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'ai_auth';
  if (e instanceof Anthropic.RateLimitError) return 'ai_busy';
  if (e instanceof Anthropic.APIConnectionError) return 'ai_unreachable';
  if (e instanceof Anthropic.APIError) return 'ai_failed';
  return null;
}

type SRow = { id: number; user_id: number; scenario: string; status: string; study_date: string; started_at: number; ended_at: number | null; last_beat: number; duration_ms: number; level: string; model: string | null; usage: string | null; report: string | null };
type TRow = { idx: number; role: string; text_en: string; text_ar: string; help_ar: string; correction: string | null; pron: string | null; new_words: string | null; api_user: string | null; api_content: string | null; flags: string | null };
const j = <T,>(s: string | null | undefined, d: T | null = null): T | null => (s ? JSON.parse(s) as T : d);

export function createTutor(db: DB, o: {
  now: () => number; today: () => string; getAI: () => AI; getSpeech: () => Speech;
  addWord: (userId: number, wordId: string) => boolean; addStudyMinutes: (userId: number, date: string, minutes: number) => void;
  /** Level the tutor speaks at (placement, raised by promotions and the smart coach). */ getLevel?: (userId: number) => string | null;
}) {
  const q = {
    insertSession: db.prepare('INSERT INTO tutor_sessions (user_id, scenario, study_date, started_at, last_beat, level, model) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    session: db.prepare('SELECT * FROM tutor_sessions WHERE id = ? AND user_id = ?'),
    sessions: db.prepare('SELECT * FROM tutor_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 50'),
    todayMs: db.prepare('SELECT COALESCE(SUM(duration_ms), 0) AS ms FROM tutor_sessions WHERE user_id = ? AND study_date = ?'),
    beat: db.prepare('UPDATE tutor_sessions SET duration_ms = ?, last_beat = ? WHERE id = ?'),
    turns: db.prepare('SELECT * FROM tutor_turns WHERE session_id = ? ORDER BY idx'),
    insertTurn: db.prepare(`INSERT INTO tutor_turns (session_id, idx, role, text_en, text_ar, help_ar, correction, pron, new_words, api_user, api_content, flags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    usage: db.prepare('UPDATE tutor_sessions SET usage = ? WHERE id = ?'),
    end: db.prepare("UPDATE tutor_sessions SET status = 'ended', ended_at = ?, report = ? WHERE id = ?"),
    profile: db.prepare('SELECT u.name, p.level FROM users u LEFT JOIN learning_paths p ON p.user_id = u.id WHERE u.id = ?'),
    known: db.prepare('SELECT word_id FROM user_words WHERE user_id = ? ORDER BY added_date DESC LIMIT 80'),
  };
  const minutesToday = (userId: number) => Math.floor(Number((q.todayMs.get(userId, o.today()) as { ms: number }).ms) / 60000);
  const turnsOf = (id: number) => q.turns.all(id) as unknown as TRow[];
  const turnDto = (t: TRow): TutorTurn => ({
    idx: t.idx, role: t.role as TutorTurn['role'], en: t.text_en, ar: t.text_ar, helpAr: t.help_ar || '',
    correction: j(t.correction), pronunciation: j(t.pron), newWords: j(t.new_words, []) ?? [], flags: j(t.flags, {}) ?? {},
  });
  function sessionDto(s: SRow): TutorSession {
    const sc = scenarioById(s.scenario)!;
    return {
      id: s.id, scenario: { id: sc.id, icon: sc.icon, title: sc.title, goal: sc.goal, phrases: sc.phrases }, status: s.status as TutorSession['status'],
      studyDate: s.study_date, startedAt: s.started_at, endedAt: s.ended_at, durationMs: s.duration_ms, level: s.level,
      report: j(s.report), usage: j(s.usage), turns: turnsOf(s.id).map(turnDto),
    };
  }
  function get(userId: number, id: unknown): SRow {
    const s = q.session.get(Number(id), userId) as unknown as SRow | undefined;
    if (!s) throw new AppError('session_not_found');
    return s;
  }
  function context(userId: number, s: SRow) {
    const prof = q.profile.get(userId) as { name?: string };
    const knownWords = (q.known.all(userId) as { word_id: string }[]).map((r) => r.word_id.replace(/-/g, ' '));
    return sessionContext({ name: (prof.name || 'friend').split(' ')[0], level: s.level, scenario: scenarioById(s.scenario)!, knownWords });
  }
  /** Count the time since the last heartbeat (capped, so a closed window does not count). */
  function touch(s: SRow): SRow {
    const now = o.now();
    const add = Math.max(0, Math.min(now - s.last_beat, BEAT_CAP_MS));
    q.beat.run(s.duration_ms + add, now, s.id);
    return { ...s, duration_ms: s.duration_ms + add, last_beat: now };
  }
  function addUsage(s: SRow, usage: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } | undefined, model: string) {
    const u = j<{ input: number; output: number; cacheRead: number; cacheWrite: number; calls: number; model: string; estimatedUsd?: number }>(s.usage, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0, model })!;
    u.input += usage?.input_tokens || 0; u.output += usage?.output_tokens || 0;
    u.cacheRead += usage?.cache_read_input_tokens || 0; u.cacheWrite += usage?.cache_creation_input_tokens || 0; u.calls += 1;
    const pr = PRICES[u.model] ?? PRICES['claude-opus-5-5'];
    u.estimatedUsd = Math.round(((u.input * pr.in + u.output * pr.out + u.cacheRead * pr.cacheRead + u.cacheWrite * pr.cacheWrite) / 1e6) * 10000) / 10000;
    q.usage.run(JSON.stringify(u), s.id);
    return u;
  }
  const requireAI = () => { const ai = o.getAI(); if (!ai.enabled) throw new AppError('ai_not_configured'); return ai; };
  const wrapAI = async <T,>(fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch (e) { const c = aiErrorCode(e); if (c) throw new AppError(c); throw e; } };

  function status(userId: number): TutorStatus {
    const sessions = q.sessions.all(userId) as unknown as SRow[];
    const ai = o.getAI();
    return {
      ai: ai.enabled, model: ai.model, speech: o.getSpeech().enabled ? 'azure' : 'local', minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES,
      scenarios: SCENARIOS.map((s) => ({ id: s.id, icon: s.icon, title: s.title, goal: s.goal, group: s.group === 'work' ? 'work' as const : 'daily' as const, practiced: sessions.filter((x) => x.scenario === s.id).length })),
      history: sessions.map((s) => { const r = j<TutorReportDto>(s.report); return { id: s.id, scenario: s.scenario, status: s.status, studyDate: s.study_date, durationMs: s.duration_ms, level: r?.ai?.level ?? null, sentences: r?.stats?.sentences ?? null }; }),
    };
  }

  function start(userId: number, scenarioId: unknown) {
    const ai = requireAI();
    const sc = scenarioById(scenarioId);
    if (!sc) throw new AppError('invalid_scenario');
    const level = o.getLevel?.(userId) || (q.profile.get(userId) as { level?: string }).level || 'pre_a1';
    const now = o.now();
    const { lastInsertRowid } = q.insertSession.run(userId, sc.id, o.today(), now, now, level, ai.model);
    q.insertTurn.run(Number(lastInsertRowid), 0, 'tutor', sc.opener.en, sc.opener.ar, '', null, null, '[]', null, null, JSON.stringify({ opener: true }));
    return { session: sessionDto(get(userId, lastInsertRowid)), minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES };
  }

  function open(userId: number, id: unknown) { return { session: sessionDto(get(userId, id)), minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES }; }

  function heartbeat(userId: number, id: unknown) {
    let s = get(userId, id);
    if (s.status === 'active') s = touch(s);
    return { durationMs: s.duration_ms, minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES };
  }

  async function turn(userId: number, id: unknown, input: unknown) {
    const ai = requireAI();
    let s = get(userId, id);
    if (s.status !== 'active') throw new AppError('session_ended');
    const i = (input ?? {}) as { text?: unknown; help?: unknown; pronunciation?: unknown };
    const text = typeof i.text === 'string' ? i.text.trim().slice(0, 600) : '';
    const help = i.help === true;
    if (!text && !help) throw new AppError('empty_turn');
    const pron = sanitizePron(i.pronunciation);
    s = touch(s);
    const turns = turnsOf(s.id);
    const lastTutor = [...turns].reverse().find((t) => t.role === 'tutor');
    const lastCorrection = j<{ needed?: boolean; correct?: string }>(lastTutor?.correction);
    // rebuild the conversation for the API: learner texts + the tutor's full previous content (incl. thinking blocks)
    const history: Msg[] = [];
    for (const t of turns) {
      if (t.role === 'learner') history.push({ role: 'user', content: t.api_user });
      else if (t.api_content) history.push({ role: 'assistant', content: JSON.parse(t.api_content) });
    }
    const learnerText = learnerTurnText({ text, help, pronunciation: pron, minutesUsed: minutesToday(userId), minutesTotal: DAILY_MINUTES, repeatTarget: lastCorrection?.needed ? lastCorrection.correct ?? null : null });
    const result = await wrapAI(() => ai.turn({ context: context(userId, s), history, learnerText }));
    const out = result.output;
    const correction = out.correction.needed ? { ...out.correction } : null;
    const idx = turns.length;
    q.insertTurn.run(s.id, idx, 'learner', text, '', '', JSON.stringify(correction), pron ? JSON.stringify(pron) : null, '[]', learnerText, null, JSON.stringify({ help, wasRepeat: Boolean(lastCorrection?.needed) }));
    q.insertTurn.run(s.id, idx + 1, 'tutor', out.reply_en, out.reply_ar, out.help_ar, JSON.stringify(correction), null, JSON.stringify(out.new_words || []),
      null, JSON.stringify(result.content), JSON.stringify({ understood: out.understood, encouragementAr: out.encouragement_ar, canEnd: out.conversation_can_end }));
    const usage = addUsage(s, result.usage, result.model || ai.model);
    const all = turnsOf(s.id);
    return { learner: turnDto(all[idx]), tutor: turnDto(all[idx + 1]), usage, minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES };
  }

  async function end(userId: number, id: unknown) {
    let s = get(userId, id);
    if (s.status === 'ended') return { session: sessionDto(s), minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES };
    s = touch(s);
    const turns = turnsOf(s.id).map(turnDto);
    const stats = computeStats(turns, s.duration_ms);
    let aiReport: TutorReportDto['ai'] = null;
    let aiError: string | null = null;
    const ai = o.getAI();
    if (ai.enabled && stats.utterances > 0) {
      try {
        const transcript = turns.map((t) => `${t.role === 'tutor' ? 'Coach' : 'Learner'}: ${t.en}${t.role === 'learner' && t.correction ? `   [corrected to: "${t.correction.correct}" (${t.correction.category})]` : ''}`).join('\n');
        const r = await ai.report({ context: context(userId, s), transcript, stats });
        aiReport = r.output;
        addUsage(get(userId, s.id), r.usage, r.model || ai.model);
      } catch (e) { aiError = aiErrorCode(e) ?? 'ai_failed'; }
    }
    const words = dedupeWords([...(aiReport?.new_words ?? []), ...stats.newWords]);
    const report: TutorReportDto = { stats, ai: aiReport, aiError, words: words.map((w) => ({ ...w, wordId: WORD_BY_EN.get(w.en.toLowerCase())?.id ?? null })) };
    q.end.run(o.now(), JSON.stringify(report), s.id);
    o.addStudyMinutes(userId, s.study_date, Math.round(s.duration_ms / 60000));
    return { session: sessionDto(get(userId, s.id)), minutesToday: minutesToday(userId), minutesGoal: DAILY_MINUTES };
  }

  function saveWords(userId: number, id: unknown) {
    const report = j<TutorReportDto>(get(userId, id).report);
    if (!report) throw new AppError('session_not_ended');
    return { added: report.words.filter((w) => w.wordId && o.addWord(userId, w.wordId)).length };
  }

  // ---------- speech proxy (keys never reach the UI) ----------
  const speechErr = (e: unknown) => { if (e instanceof SpeechError) return new AppError(e.code); return e; };
  async function recognize(wav: unknown, ref: unknown) {
    const sp = o.getSpeech();
    if (!sp.enabled) throw new AppError('speech_not_configured');
    const buf = wav instanceof Uint8Array ? Buffer.from(wav) : null;
    if (!buf || buf.length < 1000 || buf.length > 4_000_000 || buf.subarray(0, 4).toString() !== 'RIFF') throw new AppError('invalid_audio');
    try { return await sp.recognize(buf, { referenceText: typeof ref === 'string' && ref ? ref.slice(0, 300) : undefined }); } catch (e) { throw speechErr(e); }
  }
  async function tts(text: unknown, slow: unknown) {
    const sp = o.getSpeech();
    if (!sp.enabled) throw new AppError('speech_not_configured');
    const t = typeof text === 'string' ? text.trim() : '';
    if (!t || t.length > 500) throw new AppError('invalid_text');
    try { return new Uint8Array((await sp.tts(t, { slow: slow === true })).audio); } catch (e) { throw speechErr(e); }
  }

  return { status, start, open, heartbeat, turn, end, saveWords, recognize, tts, summary: (u: number) => ({ minutesToday: minutesToday(u), minutesGoal: DAILY_MINUTES, ai: o.getAI().enabled }) };
}
export type Tutor = ReturnType<typeof createTutor>;

// ---------------- helpers ----------------
export function sanitizePron(p: unknown): Pron | null {
  if (!p || typeof p !== 'object') return null;
  const x = p as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null);
  return {
    accuracy: n(x.accuracy), fluency: n(x.fluency), completeness: n(x.completeness), prosody: n(x.prosody), pronScore: n(x.pronScore),
    words: Array.isArray(x.words) ? x.words.slice(0, 60).map((w: Record<string, unknown>) => ({ word: String(w.word || '').slice(0, 40), accuracy: n(w.accuracy) ?? 0, errorType: String(w.errorType || 'None').slice(0, 20) })) : [],
  };
}
function dedupeWords(list: { en: string; ar: string }[]) {
  const seen = new Set<string>();
  return list.filter((w) => w?.en && !seen.has(w.en.toLowerCase()) && seen.add(w.en.toLowerCase())).slice(0, 12);
}
/** Numbers measured from the conversation itself (not estimated by the model). */
export function computeStats(turns: TutorTurn[], durationMs: number): TutorStats {
  const learner = turns.filter((t) => t.role === 'learner' && t.en);
  const sentences = learner.reduce((n, t) => n + Math.max(1, (t.en.match(/[^.!?]+[.!?]*/g) || []).filter((x) => /[a-z]/i.test(x)).length), 0);
  const words = learner.flatMap((t) => t.en.toLowerCase().match(/[a-z']+/g) || []);
  const corrections = learner.filter((t) => t.correction);
  const byCategory: Record<string, number> = {};
  for (const t of corrections) byCategory[t.correction!.category] = (byCategory[t.correction!.category] || 0) + 1;
  const scored = learner.filter((t) => t.pronunciation && t.pronunciation.pronScore != null);
  const avg = (k: 'pronScore' | 'accuracy' | 'fluency') => (scored.length ? Math.round(scored.reduce((n, t) => n + (t.pronunciation![k] ?? 0), 0) / scored.length) : null);
  const weak: Record<string, number> = {};
  for (const t of scored) for (const w of t.pronunciation!.words || []) if (w.accuracy < 60 && w.word) weak[w.word.toLowerCase()] = Math.min(weak[w.word.toLowerCase()] ?? 100, w.accuracy);
  return {
    minutes: Math.round((durationMs / 60000) * 10) / 10, utterances: learner.length, sentences, wordsSpoken: words.length, uniqueWords: new Set(words).size,
    corrections: corrections.length, correctionsByCategory: byCategory, helpRequests: turns.filter((t) => t.role === 'learner' && t.flags?.help).length,
    pronunciation: scored.length ? { scoredAnswers: scored.length, pronScore: avg('pronScore'), accuracy: avg('accuracy'), fluency: avg('fluency'), weakWords: Object.entries(weak).sort((a, b) => a[1] - b[1]).slice(0, 8).map(([word, accuracy]) => ({ word, accuracy })) } : null,
    newWords: dedupeWords(turns.filter((t) => t.role === 'tutor').flatMap((t) => t.newWords || [])),
  };
}
