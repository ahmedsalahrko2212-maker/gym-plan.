/**
 * Phase 5 — AI voice tutor: sessions, turns, daily 20-minute timer, report, speech proxy.
 */
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { SCENARIOS, scenarioById } from './scenarios.js';
import { sessionContext, learnerTurnText } from './ai.js';
import { WORD_BY_EN } from '../data/wordBank.js';

export const DAILY_MINUTES = 20;
const BEAT_CAP_MS = 30_000;
// USD per million tokens, for the cost estimate shown to the learner (Anthropic list prices).
const PRICES = {
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

function aiError(e) {
  if (e?.code === 'ai_refused' || e?.code === 'ai_bad_output') return { status: 502, code: e.code };
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: 502, code: 'ai_auth' };
  if (e instanceof Anthropic.RateLimitError) return { status: 503, code: 'ai_busy' };
  if (e instanceof Anthropic.APIConnectionError) return { status: 503, code: 'ai_unreachable' };
  if (e instanceof Anthropic.APIError) return { status: 502, code: 'ai_failed' };
  return null;
}

export function registerTutor(app, { db, auth, HttpError, localDate, ai, speech, clock = Date.now, addWordToNotebook, addStudyMinutes, getLevel = () => null }) {
  const q = {
    insertSession: db.prepare(`INSERT INTO tutor_sessions (user_id, scenario, study_date, started_at, last_beat, level, model)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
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

  const minutesToday = (userId, today) => Math.floor(q.todayMs.get(userId, today).ms / 60000);
  const j = (s, d = null) => (s ? JSON.parse(s) : d);

  function turnDto(t) {
    return {
      idx: t.idx, role: t.role, en: t.text_en, ar: t.text_ar, helpAr: t.help_ar || '',
      correction: j(t.correction), pronunciation: j(t.pron), newWords: j(t.new_words, []), flags: j(t.flags, {}),
    };
  }
  function sessionDto(s, withTurns = true) {
    const sc = scenarioById(s.scenario);
    const dto = {
      id: s.id, scenario: { id: sc.id, icon: sc.icon, title: sc.title, goal: sc.goal, phrases: sc.phrases }, status: s.status,
      studyDate: s.study_date, startedAt: s.started_at, endedAt: s.ended_at, durationMs: s.duration_ms, level: s.level,
      report: j(s.report), usage: j(s.usage),
    };
    if (withTurns) dto.turns = q.turns.all(s.id).map(turnDto);
    return dto;
  }
  function getSession(req) {
    const s = q.session.get(Number(req.params.id), req.user.id);
    if (!s) throw new HttpError(404, 'session_not_found');
    return s;
  }
  function context(userId, s) {
    const prof = q.profile.get(userId);
    const knownWords = q.known.all(userId).map((r) => r.word_id.replace(/-/g, ' '));
    return sessionContext({ name: (prof.name || 'friend').split(' ')[0], level: s.level, scenario: scenarioById(s.scenario), knownWords });
  }
  /** Adds the time since the last heartbeat (capped, so a closed tab doesn't count). */
  function touch(s) {
    const now = clock();
    const add = Math.max(0, Math.min(now - s.last_beat, BEAT_CAP_MS));
    q.beat.run(s.duration_ms + add, now, s.id);
    return { ...s, duration_ms: s.duration_ms + add, last_beat: now };
  }
  function addUsage(s, usage, model) {
    const u = j(s.usage, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0, model });
    u.input += usage?.input_tokens || 0;
    u.output += usage?.output_tokens || 0;
    u.cacheRead += usage?.cache_read_input_tokens || 0;
    u.cacheWrite += usage?.cache_creation_input_tokens || 0;
    u.calls += 1;
    const pr = PRICES[u.model] || PRICES['claude-opus-5-5'];
    u.estimatedUsd = Math.round(((u.input * pr.in + u.output * pr.out + u.cacheRead * pr.cacheRead + u.cacheWrite * pr.cacheWrite) / 1e6) * 10000) / 10000;
    q.usage.run(JSON.stringify(u), s.id);
    return u;
  }
  const requireAI = () => { if (!ai.enabled) throw new HttpError(503, 'ai_not_configured'); };

  // ---------------- status & history ----------------
  app.get('/api/tutor/status', auth, (req, res) => {
    const today = localDate(req.query.today);
    const sessions = q.sessions.all(req.user.id);
    res.json({
      ai: ai.enabled, model: ai.model, speech: speech.enabled ? 'azure' : 'browser',
      minutesToday: minutesToday(req.user.id, today), minutesGoal: DAILY_MINUTES,
      scenarios: SCENARIOS.map((s) => ({
        id: s.id, icon: s.icon, title: s.title, goal: s.goal, group: s.group || 'daily',
        practiced: sessions.filter((x) => x.scenario === s.id).length,
      })),
      history: sessions.map((s) => {
        const r = j(s.report);
        return { id: s.id, scenario: s.scenario, status: s.status, studyDate: s.study_date, durationMs: s.duration_ms, level: r?.ai?.level || null, sentences: r?.stats?.sentences ?? null };
      }),
    });
  });

  app.get('/api/tutor/sessions/:id', auth, (req, res) => {
    res.json({ session: sessionDto(getSession(req)), minutesToday: minutesToday(req.user.id, localDate(req.query.today)), minutesGoal: DAILY_MINUTES });
  });

  // ---------------- conversation ----------------
  app.post('/api/tutor/sessions', auth, (req, res) => {
    requireAI();
    const sc = scenarioById(req.body?.scenario);
    if (!sc) throw new HttpError(400, 'invalid_scenario');
    const today = localDate(req.body?.today);
    const placed = q.profile.get(req.user.id)?.level || 'pre_a1';
    const order = ['pre_a1', 'a1', 'a2', 'b1', 'b2'];
    const coached = getLevel(req.user.id, today);
    const level = coached && order.indexOf(coached) > order.indexOf(placed) ? coached : placed;
    const now = clock();
    const { lastInsertRowid } = q.insertSession.run(req.user.id, sc.id, today, now, now, level, ai.model);
    q.insertTurn.run(lastInsertRowid, 0, 'tutor', sc.opener.en, sc.opener.ar, '', null, null, '[]', null, null, JSON.stringify({ opener: true }));
    res.status(201).json({ session: sessionDto(q.session.get(lastInsertRowid, req.user.id)), minutesToday: minutesToday(req.user.id, today), minutesGoal: DAILY_MINUTES });
  });

  app.post('/api/tutor/sessions/:id/heartbeat', auth, (req, res) => {
    let s = getSession(req);
    if (s.status === 'active') s = touch(s);
    res.json({ durationMs: s.duration_ms, minutesToday: minutesToday(req.user.id, localDate(req.body?.today)), minutesGoal: DAILY_MINUTES });
  });

  app.post('/api/tutor/sessions/:id/turn', auth, async (req, res, next) => {
    try {
      requireAI();
      let s = getSession(req);
      if (s.status !== 'active') throw new HttpError(409, 'session_ended');
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 600) : '';
      const help = req.body?.help === true;
      if (!text && !help) throw new HttpError(400, 'empty_turn');
      const pron = sanitizePron(req.body?.pronunciation);
      const today = localDate(req.body?.today);
      s = touch(s);

      const turns = q.turns.all(s.id);
      const lastTutor = [...turns].reverse().find((t) => t.role === 'tutor');
      const lastCorrection = j(lastTutor?.correction);
      // Rebuild the API conversation: learner text + the tutor's full previous content (incl. thinking blocks).
      const history = [];
      for (const t of turns) {
        if (t.role === 'learner') history.push({ role: 'user', content: t.api_user });
        else if (t.api_content) history.push({ role: 'assistant', content: j(t.api_content) });
      }
      const learnerText = learnerTurnText({
        text, help, pronunciation: pron, minutesUsed: minutesToday(req.user.id, today), minutesTotal: DAILY_MINUTES,
        repeatTarget: lastCorrection?.needed ? lastCorrection.correct : null,
      });

      const result = await ai.turn({ context: context(req.user.id, s), history, learnerText });
      const out = result.output;
      const correction = out.correction.needed ? { ...out.correction } : null;
      const idx = turns.length;
      q.insertTurn.run(s.id, idx, 'learner', text, '', '', JSON.stringify(correction), pron ? JSON.stringify(pron) : null, '[]', learnerText, null, JSON.stringify({ help, wasRepeat: Boolean(lastCorrection?.needed) }));
      q.insertTurn.run(s.id, idx + 1, 'tutor', out.reply_en, out.reply_ar, out.help_ar, JSON.stringify(correction), null, JSON.stringify(out.new_words || []),
        null, JSON.stringify(result.content), JSON.stringify({ understood: out.understood, encouragementAr: out.encouragement_ar, canEnd: out.conversation_can_end }));
      const usage = addUsage(s, result.usage, result.model || ai.model);
      res.json({
        learner: turnDto(q.turns.all(s.id)[idx]), tutor: turnDto(q.turns.all(s.id)[idx + 1]), usage,
        minutesToday: minutesToday(req.user.id, today), minutesGoal: DAILY_MINUTES,
      });
    } catch (e) {
      const m = aiError(e);
      if (m) return next(new HttpError(m.status, m.code));
      return next(e);
    }
  });

  app.post('/api/tutor/sessions/:id/end', auth, async (req, res, next) => {
    try {
      let s = getSession(req);
      if (s.status === 'ended') return res.json({ session: sessionDto(s) });
      const today = localDate(req.body?.today);
      s = touch(s);
      const turns = q.turns.all(s.id).map(turnDto);
      const stats = computeStats(turns, s.duration_ms);
      let aiReport = null;
      let aiErrorCode = null;
      if (ai.enabled && stats.utterances > 0) {
        try {
          const transcript = turns.map((t) => `${t.role === 'tutor' ? 'Coach' : 'Learner'}: ${t.en}${t.role === 'learner' && t.correction ? `   [corrected to: "${t.correction.correct}" (${t.correction.category})]` : ''}`).join('\n');
          const r = await ai.report({ context: context(req.user.id, s), transcript, stats });
          aiReport = r.output;
          addUsage(q.session.get(s.id, req.user.id), r.usage, r.model || ai.model);
        } catch (e) {
          aiErrorCode = aiError(e)?.code || 'ai_failed';
        }
      }
      // Words from this conversation that exist in the word bank can be saved to the notebook.
      const words = dedupeWords([...(aiReport?.new_words || []), ...stats.newWords]);
      const report = { stats, ai: aiReport, aiError: aiErrorCode, words: words.map((w) => ({ ...w, wordId: WORD_BY_EN.get(w.en.toLowerCase())?.id || null })) };
      q.end.run(clock(), JSON.stringify(report), s.id);
      addStudyMinutes(req.user.id, today, Math.round(s.duration_ms / 60000));
      res.json({ session: sessionDto(q.session.get(s.id, req.user.id)), minutesToday: minutesToday(req.user.id, today), minutesGoal: DAILY_MINUTES });
    } catch (e) { next(e); }
  });

  app.post('/api/tutor/sessions/:id/save-words', auth, (req, res) => {
    const s = getSession(req);
    const report = j(s.report);
    if (!report) throw new HttpError(409, 'session_not_ended');
    const today = localDate(req.body?.today);
    const added = report.words.filter((w) => w.wordId && addWordToNotebook(req.user.id, w.wordId, today)).length;
    res.json({ added });
  });

  // ---------------- speech ----------------
  app.post('/api/speech/recognize', auth, express.raw({ type: ['audio/wav', 'audio/x-wav', 'application/octet-stream'], limit: '4mb' }), async (req, res, next) => {
    try {
      if (!speech.enabled) throw new HttpError(503, 'speech_not_configured');
      if (!Buffer.isBuffer(req.body) || req.body.length < 1000) throw new HttpError(400, 'invalid_audio');
      if (req.body.subarray(0, 4).toString() !== 'RIFF') throw new HttpError(400, 'invalid_audio');
      const ref = typeof req.query.ref === 'string' ? req.query.ref.slice(0, 300) : undefined;
      res.json(await speech.recognize(req.body, { referenceText: ref }));
    } catch (e) {
      if (e.code === 'speech_auth' || e.code === 'speech_failed') return next(new HttpError(502, e.code));
      return next(e);
    }
  });

  app.get('/api/speech/tts', auth, async (req, res, next) => {
    try {
      if (!speech.enabled) throw new HttpError(503, 'speech_not_configured');
      const text = String(req.query.text || '').trim();
      if (!text || text.length > 500) throw new HttpError(400, 'invalid_text');
      const { audio, cached } = await speech.tts(text, { slow: req.query.slow === '1' });
      res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-TTS-Cache': cached ? 'hit' : 'miss' });
      res.send(audio);
    } catch (e) {
      if (e.code === 'speech_auth' || e.code === 'speech_failed') return next(new HttpError(502, e.code));
      return next(e);
    }
  });

  return {
    summary(userId, today) { return { minutesToday: minutesToday(userId, today), minutesGoal: DAILY_MINUTES, ai: ai.enabled }; },
  };
}

// ---------------- helpers ----------------
function sanitizePron(p) {
  if (!p || typeof p !== 'object') return null;
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null);
  return {
    accuracy: n(p.accuracy), fluency: n(p.fluency), completeness: n(p.completeness), prosody: n(p.prosody), pronScore: n(p.pronScore),
    words: Array.isArray(p.words) ? p.words.slice(0, 60).map((w) => ({ word: String(w.word || '').slice(0, 40), accuracy: n(w.accuracy) ?? 0, errorType: String(w.errorType || 'None').slice(0, 20) })) : [],
  };
}

function dedupeWords(list) {
  const seen = new Set();
  return list.filter((w) => w?.en && !seen.has(w.en.toLowerCase()) && seen.add(w.en.toLowerCase())).slice(0, 12);
}

/** Numbers measured from the conversation itself (not estimated by the model). */
export function computeStats(turns, durationMs) {
  const learner = turns.filter((t) => t.role === 'learner' && t.en);
  const sentences = learner.reduce((n, t) => n + Math.max(1, (t.en.match(/[^.!?]+[.!?]*/g) || []).filter((x) => /[a-z]/i.test(x)).length), 0);
  const words = learner.flatMap((t) => t.en.toLowerCase().match(/[a-z']+/g) || []);
  const corrections = learner.filter((t) => t.correction);
  const byCategory = {};
  for (const t of corrections) byCategory[t.correction.category] = (byCategory[t.correction.category] || 0) + 1;
  const scored = learner.filter((t) => t.pronunciation && t.pronunciation.pronScore != null);
  const avg = (k) => (scored.length ? Math.round(scored.reduce((n, t) => n + (t.pronunciation[k] ?? 0), 0) / scored.length) : null);
  const weak = {};
  for (const t of scored) for (const w of t.pronunciation.words || []) if (w.accuracy < 60 && w.word) weak[w.word.toLowerCase()] = Math.min(weak[w.word.toLowerCase()] ?? 100, w.accuracy);
  const newWords = turns.filter((t) => t.role === 'tutor').flatMap((t) => t.newWords || []);
  return {
    minutes: Math.round((durationMs / 60000) * 10) / 10,
    utterances: learner.length,
    sentences,
    wordsSpoken: words.length,
    uniqueWords: new Set(words).size,
    corrections: corrections.length,
    correctionsByCategory: byCategory,
    helpRequests: turns.filter((t) => t.role === 'learner' && t.flags?.help).length,
    pronunciation: scored.length ? { scoredAnswers: scored.length, pronScore: avg('pronScore'), accuracy: avg('accuracy'), fluency: avg('fluency'), weakWords: Object.entries(weak).sort((a, b) => a[1] - b[1]).slice(0, 8).map(([word, accuracy]) => ({ word, accuracy })) } : null,
    newWords: dedupeWords(newWords),
  };
}
