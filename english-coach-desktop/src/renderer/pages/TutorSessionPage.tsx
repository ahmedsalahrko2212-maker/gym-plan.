import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Correction, PronScores, TutorSession } from '../../shared/tutor';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import TutorReport from '../tutor/TutorReport';
import { WavRecorder, recognize, speakTutor, stopVoice } from '../tutor/voice';

const HEARTBEAT_MS = 15_000;
type Phase = 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking' | 'ending';
export const scoreTone = (v: number | null | undefined) => (v == null ? '' : v >= 80 ? 'good' : v >= 60 ? 'ok' : 'weak');

/** A live voice conversation: record (Azure) or type, the tutor answers and speaks, corrections, pronunciation, report. */
export default function TutorSessionPage() {
  const id = Number(useParams().id);
  const { t, fmt, lang, settings } = useApp();
  const [session, setSession] = useState<TutorSession | null>(null);
  const [mode, setMode] = useState<'azure' | 'local'>('local');
  const [minutes, setMinutes] = useState({ today: 0, goal: 20 });
  const [phase, setPhase] = useState<Phase>('idle');
  const [level, setLevel] = useState(0);
  const [slow, setSlow] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [shownAr, setShownAr] = useState<Record<number, boolean>>({});
  const [showPhrases, setShowPhrases] = useState(false);
  const rec = useRef<WavRecorder | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const slowRef = useRef(slow); slowRef.current = slow;

  const load = useCallback(async () => {
    const [st, s] = await Promise.all([call(bridge().tutor.status()), call(bridge().tutor.open(id))]);
    setMode(st.speech); setTyping(st.speech !== 'azure');
    setSession(s.session); setMinutes({ today: s.minutesToday, goal: s.minutesGoal });
  }, [id]);
  useEffect(() => { load().catch((e: ApiError) => setError(e.code)); return () => { stopVoice(); rec.current?.cancel(); }; }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' }); }, [session?.turns.length, phase]);

  const active = session?.status === 'active';
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => { call(bridge().tutor.heartbeat(id)).then((r) => setMinutes({ today: r.minutesToday, goal: r.minutesGoal })).catch(() => {}); }, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [active, id]);

  const say = (text: string, s = slowRef.current) => speakTutor(text, { slow: s, mode, rate: settings.speechRate });
  const send = async ({ text = '', help = false, pronunciation = null }: { text?: string; help?: boolean; pronunciation?: PronScores | null }) => {
    setError(''); setNotice(''); setPhase('thinking');
    try {
      const r = await call(bridge().tutor.turn(id, { text, help, pronunciation }));
      setSession((s) => s && { ...s, turns: [...s.turns, r.learner, r.tutor] });
      setMinutes({ today: r.minutesToday, goal: r.minutesGoal });
      setPhase('speaking');
      await say(r.tutor.en);
    } catch (e) { setError((e as ApiError).code); } finally { setPhase('idle'); }
  };

  const startRecording = async () => {
    stopVoice(); setError(''); setNotice('');
    if (mode !== 'azure') { setNotice(t('tutor.s.needsAzure')); setTyping(true); return; }
    try {
      rec.current = new WavRecorder({ deviceId: settings.microphoneId, onLevel: setLevel, onAutoStop: () => { stopRecording(); } });
      await rec.current.start();
      setPhase('recording');
    } catch (e) {
      rec.current = null;
      setError((e as DOMException).name === 'NotAllowedError' ? 'micDenied' : 'micUnsupported');
      setTyping(true);
    }
  };
  async function stopRecording() {
    const r = rec.current;
    if (!r) return;
    rec.current = null; setLevel(0); setPhase('transcribing');
    try {
      const { wav, seconds } = await r.stop();
      if (seconds < 0.4) { setNotice(t('tutor.s.nothingHeard')); setPhase('idle'); return; }
      const out = await recognize(wav);
      if (!out.text) { setNotice(t('tutor.s.nothingHeard')); setPhase('idle'); return; }
      await send({ text: out.text, pronunciation: out.pronunciation });
    } catch (e) { setError((e as ApiError).code || 'speech_failed'); setPhase('idle'); }
  }
  const micClick = () => { if (phase === 'recording') stopRecording(); else if (phase === 'idle' || phase === 'speaking') startRecording(); };
  const end = async () => {
    stopVoice(); rec.current?.cancel(); rec.current = null; setPhase('ending');
    try { const r = await call(bridge().tutor.end(id)); setSession(r.session); setMinutes({ today: r.minutesToday, goal: r.minutesGoal }); document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { setError((e as ApiError).code); } finally { setPhase('idle'); }
  };

  // keyboard: Space = mic (when not typing)
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(tag)) return;
      e.preventDefault(); micClick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error && !session) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/tutor" className="btn btn-ghost">{t('tutor.r.back')}</Link></div>;
  if (!session) return <div className="boot"><div className="spinner" /></div>;
  const turns = session.turns;
  const lastTutor = [...turns].reverse().find((x) => x.role === 'tutor');
  const busy = ['transcribing', 'thinking', 'ending'].includes(phase);
  const timeUp = minutes.today >= minutes.goal;
  const pct = Math.min(100, (minutes.today / minutes.goal) * 100);
  const errText = error && (t(`tutor.s.${error}`) !== `tutor.s.${error}` ? t(`tutor.s.${error}`) : t(`errors.${error}`));

  return (
    <div className="page tutor-page">
      <Link to="/tutor" className="back-link">← {t('tutor.r.back')}</Link>
      <div className="tutor-head">
        <span className="sc-icon">{session.scenario.icon}</span>
        <div className="flex1 min0"><h1 data-testid="tutor-title">{session.scenario.title[lang]}</h1><p className="muted">{session.scenario.goal[lang]}</p></div>
        <div className="card tutor-meter" data-testid="tutor-meter">
          <small className="muted">{t('tutor.today')}</small>
          <strong dir="ltr">{fmt(minutes.today)} / {fmt(minutes.goal)}</strong>
          <div className="bar"><span style={{ inlineSize: `${pct}%` }} /></div>
        </div>
      </div>
      {session.status === 'ended' && session.report && <TutorReport session={session} mode={mode} />}
      {active && <button type="button" className="link" onClick={() => setShowPhrases((v) => !v)} data-testid="btn-phrases">💬 {t('tutor.s.phrases')}</button>}
      {active && showPhrases && (
        <div className="card kw-list two" data-testid="phrases">
          {session.scenario.phrases.map((p) => <button key={p.en} type="button" className="kw-chip" onClick={() => say(p.en)}><strong dir="ltr">{p.en}</strong><span>{p.ar}</span></button>)}
        </div>
      )}
      <section className="convo" data-testid="convo">
        {session.status === 'ended' && <h3>{t('tutor.r.transcript')}</h3>}
        {turns.map((turn) => (turn.role === 'tutor' ? (
          <div key={turn.idx} className="tmsg coach" data-testid="tutor-msg">
            <span className="tm-avatar">🧑‍🏫</span>
            <div className="tm-body">
              {turn.correction && <CorrectionCard c={turn.correction} say={say} mode={mode} />}
              <div className="tm-bubble">
                <div className="tm-en" dir="ltr" data-testid="tutor-en">{turn.en}</div>
                {shownAr[turn.idx] && <div className="tm-ar" data-testid="tutor-ar">{turn.ar}</div>}
              </div>
              {turn.helpAr && <div className="tm-help" data-testid="tutor-help">💡 {turn.helpAr}</div>}
              {turn.flags?.encouragementAr && <div className="tm-enc">{turn.flags.encouragementAr}</div>}
              <div className="row tm-actions">
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => say(turn.en, false)} data-testid="tm-repeat"><Icon name="speaker" size={14} /> {t('tutor.s.repeat')}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => say(turn.en, true)} data-testid="tm-slow">🐢 {t('tutor.s.slow')}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShownAr((x) => ({ ...x, [turn.idx]: !x[turn.idx] }))} data-testid="tm-translate">🌐 {shownAr[turn.idx] ? t('tutor.s.hideTranslate') : t('tutor.s.translate')}</button>
              </div>
            </div>
          </div>
        ) : (
          <div key={turn.idx} className="tmsg me" data-testid="learner-msg">
            <div className="tm-body">
              <div className="tm-bubble" dir="ltr">{turn.flags?.help && !turn.en ? `🤔 ${t('tutor.s.dontUnderstand')}` : turn.en}</div>
              {turn.pronunciation?.pronScore != null && <PronLine p={turn.pronunciation} />}
            </div>
          </div>
        )))}
        {phase === 'thinking' && <div className="tmsg coach"><span className="tm-avatar">🧑‍🏫</span><div className="tm-bubble typing"><span /><span /><span /></div></div>}
        <div ref={endRef} />
      </section>
      {active && (
        <div className="dock card" data-testid="dock">
          {timeUp && <div className="alert alert-ok small" data-testid="time-up">{t('tutor.s.timeUp')}</div>}
          {!timeUp && lastTutor?.flags?.canEnd && <div className="alert alert-ok small">{t('tutor.s.canEnd')}</div>}
          {notice && <div className="alert alert-warn small" data-testid="tutor-notice">{notice}</div>}
          {errText && <div className="alert alert-error small" data-testid="tutor-error">{errText}</div>}
          <div className="dock-status" data-testid="tutor-phase">
            {phase === 'recording' ? t('tutor.s.listening') : phase === 'transcribing' ? t('tutor.s.transcribing') : phase === 'thinking' ? t('tutor.s.thinking') : phase === 'speaking' ? t('tutor.s.speaking') : phase === 'ending' ? t('tutor.s.ending') : mode === 'azure' ? t('tutor.s.tapToTalk') : t('tutor.s.typeToTalk')}
          </div>
          <div className="dock-row">
            <button type="button" className="btn btn-ghost dock-side" onClick={() => send({ help: true })} disabled={busy || phase === 'recording'} data-testid="btn-help">🤔 {t('tutor.s.dontUnderstand')}</button>
            <button type="button" className={`mic-btn ${phase} ${mode !== 'azure' ? 'off' : ''}`} onClick={micClick} disabled={busy} aria-label={t('tutor.s.tapToTalk')} data-testid="mic"
              style={phase === 'recording' ? { boxShadow: `0 0 0 ${6 + level * 26}px rgba(239, 68, 68, .18)` } : undefined}>
              <Icon name={phase === 'recording' ? 'pause' : 'mic'} size={32} />
            </button>
            <button type="button" className={`btn dock-side ${slow ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSlow((v) => !v)} aria-pressed={slow} data-testid="btn-slow">🐢 {t('tutor.s.slowMode')}</button>
          </div>
          {typing && (
            <form className="reply-row" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { const x = draft.trim(); setDraft(''); send({ text: x }); } }}>
              <input dir="ltr" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('tutor.s.typePlaceholder')} data-testid="type-input" disabled={busy} autoFocus />
              <button className="btn btn-primary" disabled={busy || !draft.trim()} data-testid="type-send">{t('tutor.s.send')}</button>
            </form>
          )}
          <div className="row-between">
            {mode === 'azure' ? <button type="button" className="link" onClick={() => setTyping((v) => !v)} data-testid="btn-type">⌨️ {t('tutor.s.type')}</button> : <span />}
            <button type="button" className="btn btn-sm btn-ghost" onClick={end} disabled={busy || turns.length < 2} data-testid="btn-end">{t('tutor.s.end')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PronLine({ p }: { p: PronScores }) {
  const { t, fmt } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="pron-line">
      <button type="button" className={`pron-chip ${scoreTone(p.pronScore)}`} onClick={() => setOpen((v) => !v)} data-testid="pron-chip">🎙️ {t('tutor.s.pron')}: <span dir="ltr">{fmt(Math.round(p.pronScore ?? 0))}/100</span></button>
      {open && <div className="pron-words" dir="ltr">{p.words.map((w, i) => <span key={i} className={`pw ${scoreTone(w.accuracy)}`} title={`${Math.round(w.accuracy)}`}>{w.word}</span>)}</div>}
    </div>
  );
}

/** What was said, the correct form, the Arabic explanation, another example; with Azure the learner can practise saying it and get a score. */
function CorrectionCard({ c, say, mode }: { c: Correction; say: (x: string, slow?: boolean) => Promise<void>; mode: 'azure' | 'local' }) {
  const { t, fmt, settings } = useApp();
  const [state, setState] = useState<'idle' | 'recording' | 'checking'>('idle');
  const [result, setResult] = useState<{ text: string; score: number | null; words: PronScores['words'] } | null>(null);
  const recRef = useRef<WavRecorder | null>(null);
  const practise = async () => {
    if (state === 'recording') {
      setState('checking');
      const r = recRef.current!; recRef.current = null;
      try { const { wav } = await r.stop(); const out = await recognize(wav, c.correct); setResult({ text: out.text, score: out.pronunciation?.pronScore ?? null, words: out.pronunciation?.words ?? [] }); } catch { setResult({ text: '', score: null, words: [] }); }
      setState('idle');
      return;
    }
    try { const r = new WavRecorder({ deviceId: settings.microphoneId }); await r.start(); recRef.current = r; setResult(null); setState('recording'); } catch { setState('idle'); }
  };
  return (
    <div className="corr-card" data-testid="correction">
      <div className="corr-title">✏️ {t('tutor.s.corr.title')}</div>
      <div className="corr-row"><small>{t('tutor.s.corr.said')}</small><s dir="ltr" data-testid="corr-said">{c.said}</s></div>
      <div className="corr-row"><small>{t('tutor.s.corr.correct')}</small><strong dir="ltr" data-testid="corr-correct">{c.correct}</strong>
        <button type="button" className="mini-play" onClick={() => say(c.correct, false)} aria-label="play" data-testid="corr-play"><Icon name="speaker" size={14} /></button>
        <button type="button" className="mini-play" onClick={() => say(c.correct, true)} aria-label="slow">🐢</button></div>
      <div className="corr-why"><small>{t('tutor.s.corr.why')}</small> <span data-testid="corr-why">{c.explanation_ar}</span></div>
      {c.another_example && <div className="corr-ex"><small>{t('tutor.s.corr.example')}:</small> <span dir="ltr">{c.another_example}</span> <button type="button" className="mini-play" onClick={() => say(c.another_example, false)} aria-label="play"><Icon name="speaker" size={14} /></button><div className="muted small">{c.another_example_ar}</div></div>}
      {mode === 'azure' && (
        <div className="row corr-practise">
          <button type="button" className={`btn btn-sm ${state === 'recording' ? 'btn-primary' : 'btn-ghost'}`} onClick={practise} disabled={state === 'checking'} data-testid="corr-try"><Icon name="mic" size={14} /> {state === 'recording' ? '■' : result ? t('tutor.s.corr.tryAgain') : t('tutor.s.corr.tryIt')}</button>
          {result && (
            <span className="row" data-testid="corr-result">
              <span dir="ltr">“{result.text || '…'}”</span>
              {result.score != null && <span className={`pron-chip ${scoreTone(result.score)}`}>{t('tutor.s.corr.yourScore')}: {fmt(Math.round(result.score))}/100 · {t(`tutor.s.scoreLabel.${scoreTone(result.score)}`)}</span>}
              {result.words.length > 0 && <span className="pron-words" dir="ltr">{result.words.map((w, i) => <span key={i} className={`pw ${scoreTone(w.accuracy)}`}>{w.word}</span>)}</span>}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
