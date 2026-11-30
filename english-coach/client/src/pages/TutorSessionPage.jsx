import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import TutorReport from '../tutor/TutorReport.jsx';
import {
  Recorder, BrowserListener, micSupported, browserRecognitionSupported, recognizeWav, speakTutor, stopVoice, unlockAudio,
} from '../tutor/audio.js';

const HEARTBEAT_MS = 15_000;
const scoreTone = (v) => (v == null ? '' : v >= 80 ? 'good' : v >= 60 ? 'ok' : 'weak');

export default function TutorSessionPage() {
  const { id } = useParams();
  const { t, pick, fmt } = useI18n();
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState('browser'); // voice: azure | browser
  const [minutes, setMinutes] = useState({ today: 0, goal: 20 });
  const [phase, setPhase] = useState('idle'); // idle | recording | transcribing | thinking | speaking | ending
  const [level, setLevel] = useState(0);
  const [slow, setSlow] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState('');
  const [shownAr, setShownAr] = useState({});
  const [showPhrases, setShowPhrases] = useState(false);
  const rec = useRef(null);
  const endRef = useRef(null);
  const slowRef = useRef(slow);
  slowRef.current = slow;

  const load = useCallback(async () => {
    const [st, s] = await Promise.all([api('GET', `/api/tutor/status?today=${today()}`), api('GET', `/api/tutor/sessions/${id}?today=${today()}`)]);
    setMode(st.speech);
    setSession(s.session);
    setMinutes({ today: s.minutesToday, goal: s.minutesGoal });
    return { st, s };
  }, [id]);

  useEffect(() => { load().catch((e) => setError(e.code)); return () => { stopVoice(); rec.current?.cancel(); }; }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' }); }, [session?.turns?.length, phase]);

  // Count conversation time while the page is open.
  const active = session?.status === 'active';
  useEffect(() => {
    if (!active) return undefined;
    const beat = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const r = await api('POST', `/api/tutor/sessions/${id}/heartbeat`, { today: today() }); setMinutes({ today: r.minutesToday, goal: r.minutesGoal }); } catch { /* next beat */ }
    };
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [active, id]);

  if (error && !session) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/tutor" className="btn btn-ghost">{t('tutor.r.back')}</Link></div>;
  if (!session) return <div className="center-block"><div className="spinner" /></div>;

  const turns = session.turns;
  const lastTutor = [...turns].reverse().find((x) => x.role === 'tutor');
  const say = (text, s = slowRef.current) => speakTutor(text, { slow: s, mode });

  // ---------------- one learner turn ----------------
  const send = async ({ text = '', help = false, pronunciation = null }) => {
    setError(''); setNotice(null); setPhase('thinking');
    try {
      const r = await api('POST', `/api/tutor/sessions/${id}/turn`, { text, help, pronunciation, today: today() });
      setSession((s) => ({ ...s, turns: [...s.turns, r.learner, r.tutor] }));
      setMinutes({ today: r.minutesToday, goal: r.minutesGoal });
      setPhase('speaking');
      await say(r.tutor.en);
    } catch (e) { setError(e.code); } finally { setPhase('idle'); }
  };

  const startRecording = async () => {
    unlockAudio();
    stopVoice();
    setError(''); setNotice(null);
    try {
      if (mode === 'azure' && micSupported()) {
        rec.current = new Recorder({ onLevel: setLevel, onAutoStop: () => stopRecording() });
      } else if (browserRecognitionSupported()) {
        rec.current = new BrowserListener();
      } else { setError('micUnsupported'); setTyping(true); return; }
      await rec.current.start();
      setPhase('recording');
    } catch (e) {
      rec.current = null;
      setError(e?.name === 'NotAllowedError' ? 'micDenied' : 'micUnsupported');
      setTyping(true);
    }
  };

  async function stopRecording() {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    setLevel(0);
    setPhase('transcribing');
    try {
      let text; let pronunciation = null;
      if (r instanceof Recorder) {
        const { wav, seconds } = await r.stop();
        if (seconds < 0.4) { setNotice({ type: 'warn', text: t('tutor.s.nothingHeard') }); setPhase('idle'); return; }
        const out = await recognizeWav(wav);
        text = out.text; pronunciation = out.pronunciation;
      } else {
        text = await r.stop();
      }
      if (!text) { setNotice({ type: 'warn', text: t('tutor.s.nothingHeard') }); setPhase('idle'); return; }
      await send({ text, pronunciation });
    } catch (e) { setError(e.code || 'speech_failed'); setPhase('idle'); }
  }

  const micClick = () => {
    if (phase === 'recording') stopRecording();
    else if (phase === 'idle' || phase === 'speaking') startRecording();
  };

  const end = async () => {
    stopVoice(); rec.current?.cancel(); rec.current = null;
    setPhase('ending');
    try {
      const r = await api('POST', `/api/tutor/sessions/${id}/end`, { today: today() });
      setSession(r.session);
      setMinutes({ today: r.minutesToday, goal: r.minutesGoal });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setError(e.code); } finally { setPhase('idle'); }
  };

  const busy = ['transcribing', 'thinking', 'ending'].includes(phase);
  const timeUp = minutes.today >= minutes.goal;
  const pct = Math.min(100, (minutes.today / minutes.goal) * 100);
  const errText = error && (t(`tutor.s.${error}`) !== `tutor.s.${error}` ? t(`tutor.s.${error}`) : t(`errors.${error}`));

  return (
    <div className="page tutor-page">
      <Link to="/tutor" className="back-link">← {t('tutor.r.back')}</Link>
      <div className="tutor-head">
        <span className="sc-icon">{session.scenario.icon}</span>
        <div className="flex1 min0">
          <h1 className="page-title" data-testid="tutor-title">{pick(session.scenario.title)}</h1>
          <p className="muted">{pick(session.scenario.goal)}</p>
        </div>
        <div className="tutor-meter" data-testid="tutor-meter">
          <small className="muted">{t('tutor.today')}</small>
          <strong dir="ltr">{fmt(minutes.today)} / {fmt(minutes.goal)}</strong>
          <div className="bar"><span style={{ width: `${pct}%` }} /></div>
        </div>
      </div>

      {session.status === 'ended' && session.report && <TutorReport session={session} voiceMode={mode} />}

      {active && (
        <button type="button" className="link mb" onClick={() => setShowPhrases((v) => !v)}>💬 {t('tutor.s.phrases')}</button>
      )}
      {active && showPhrases && (
        <div className="card phrases" data-testid="phrases">
          {session.scenario.phrases.map((p) => (
            <button key={p.en} type="button" className="kw-chip" onClick={() => say(p.en)}><strong dir="ltr">{p.en}</strong><span>{p.ar}</span></button>
          ))}
        </div>
      )}

      <section className="convo" data-testid="convo">
        {session.status === 'ended' && <h3 className="section-title">{t('tutor.r.transcript')}</h3>}
        {turns.map((turn) => (turn.role === 'tutor'
          ? (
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
                <div className="tm-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => say(turn.en, false)} data-testid="tm-repeat"><Icon name="speaker" size={14} /> {t('tutor.s.repeat')}</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => say(turn.en, true)} data-testid="tm-slow">🐢 {t('tutor.s.slow')}</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShownAr((s) => ({ ...s, [turn.idx]: !s[turn.idx] }))} data-testid="tm-translate">
                    🌐 {shownAr[turn.idx] ? t('tutor.s.hideTranslate') : t('tutor.s.translate')}
                  </button>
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
        <div className="dock" data-testid="dock">
          {timeUp && <div className="alert alert-success small" data-testid="time-up">{t('tutor.s.timeUp')}</div>}
          {!timeUp && lastTutor?.flags?.canEnd && <div className="alert alert-success small">{t('tutor.s.canEnd')}</div>}
          {notice && <div className={`alert alert-${notice.type} small`}>{notice.text}</div>}
          {errText && <div className="alert alert-error small" data-testid="tutor-error">{errText}</div>}
          <div className="dock-status" data-testid="tutor-phase">
            {phase === 'recording' ? t('tutor.s.listening') : phase === 'transcribing' ? t('tutor.s.transcribing') : phase === 'thinking' ? t('tutor.s.thinking') : phase === 'speaking' ? t('tutor.s.speaking') : phase === 'ending' ? t('tutor.s.ending') : t('tutor.s.tapToTalk')}
          </div>
          <div className="dock-row">
            <button type="button" className="btn btn-ghost dock-side" onClick={() => send({ help: true })} disabled={busy || phase === 'recording'} data-testid="btn-help">🤔<span>{t('tutor.s.dontUnderstand')}</span></button>
            <button type="button" className={`mic-btn ${phase}`} onClick={micClick} disabled={busy} aria-label={t('tutor.s.tapToTalk')} data-testid="mic"
              style={phase === 'recording' ? { boxShadow: `0 0 0 ${6 + level * 26}px rgba(239, 68, 68, .18)` } : undefined}>
              <Icon name={phase === 'recording' ? 'pause' : 'mic'} size={34} />
            </button>
            <button type="button" className={`btn dock-side ${slow ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSlow((v) => !v)} aria-pressed={slow} data-testid="btn-slow">🐢<span>{t('tutor.s.slowMode')}</span></button>
          </div>
          <div className="dock-row small-row">
            <button type="button" className="link" onClick={() => setTyping((v) => !v)} data-testid="btn-type">⌨️ {t('tutor.s.type')}</button>
            <button type="button" className="btn btn-sm btn-outline" onClick={end} disabled={busy || turns.length < 2} data-testid="btn-end">{t('tutor.s.end')}</button>
          </div>
          {typing && (
            <form className="reply-row" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { const x = draft.trim(); setDraft(''); send({ text: x }); } }}>
              <input dir="ltr" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('tutor.s.typePlaceholder')} data-testid="type-input" disabled={busy} />
              <button className="btn btn-primary" disabled={busy || !draft.trim()} data-testid="type-send">{t('tutor.s.send')}</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function PronLine({ p }) {
  const { t, fmt } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="pron-line">
      <button type="button" className={`pron-chip ${scoreTone(p.pronScore)}`} onClick={() => setOpen((v) => !v)} data-testid="pron-chip">
        🎙️ {t('tutor.s.pron')}: <span dir="ltr">{fmt(Math.round(p.pronScore))}/100</span>
      </button>
      {open && <div className="pron-words" dir="ltr">{p.words.map((w, i) => <span key={i} className={`pw ${scoreTone(w.accuracy)}`} title={`${Math.round(w.accuracy)}`}>{w.word}</span>)}</div>}
    </div>
  );
}

/** Shows what was said, the correct form, the Arabic explanation, another example, and lets the learner practise saying it. */
function CorrectionCard({ c, say, mode }) {
  const { t, fmt } = useI18n();
  const [state, setState] = useState('idle');
  const [result, setResult] = useState(null);
  const recRef = useRef(null);

  const practise = async () => {
    unlockAudio();
    if (state === 'recording') {
      setState('checking');
      const r = recRef.current; recRef.current = null;
      try {
        if (r instanceof Recorder) {
          const { wav } = await r.stop();
          const out = await recognizeWav(wav, c.correct);
          setResult({ text: out.text, score: out.pronunciation?.pronScore ?? null, words: out.pronunciation?.words || [] });
        } else {
          const text = await r.stop();
          const norm = (s) => s.toLowerCase().replace(/[^a-z' ]/g, '').trim();
          setResult({ text, score: null, match: norm(text) === norm(c.correct) });
        }
      } catch { setResult({ text: '', score: null }); }
      setState('idle');
      return;
    }
    try {
      const r = mode === 'azure' && micSupported() ? new Recorder({}) : browserRecognitionSupported() ? new BrowserListener() : null;
      if (!r) return;
      await r.start();
      recRef.current = r;
      setResult(null);
      setState('recording');
    } catch { setState('idle'); }
  };

  return (
    <div className="corr-card" data-testid="correction">
      <div className="corr-title">✏️ {t('tutor.s.corr.title')}</div>
      <div className="corr-row"><small>{t('tutor.s.corr.said')}</small><s dir="ltr" data-testid="corr-said">{c.said}</s></div>
      <div className="corr-row"><small>{t('tutor.s.corr.correct')}</small>
        <strong dir="ltr" data-testid="corr-correct">{c.correct}</strong>
        <button type="button" className="mini-play" onClick={() => say(c.correct, false)} aria-label="play" data-testid="corr-play"><Icon name="speaker" size={14} /></button>
        <button type="button" className="mini-play" onClick={() => say(c.correct, true)} aria-label="slow">🐢</button>
      </div>
      <div className="corr-why"><small>{t('tutor.s.corr.why')}</small> <span data-testid="corr-why">{c.explanation_ar}</span></div>
      {c.another_example && (
        <div className="corr-ex"><small>{t('tutor.s.corr.example')}:</small> <span dir="ltr">{c.another_example}</span>
          <button type="button" className="mini-play" onClick={() => say(c.another_example, false)} aria-label="play"><Icon name="speaker" size={14} /></button>
          <div className="muted small">{c.another_example_ar}</div></div>
      )}
      <div className="corr-practise">
        <button type="button" className={`btn btn-sm ${state === 'recording' ? 'btn-primary' : 'btn-outline'}`} onClick={practise} disabled={state === 'checking'} data-testid="corr-try">
          <Icon name="mic" size={14} /> {state === 'recording' ? '■' : result ? t('tutor.s.corr.tryAgain') : t('tutor.s.corr.tryIt')}
        </button>
        {result && (
          <span className="corr-result" data-testid="corr-result">
            <span dir="ltr">“{result.text || '…'}”</span>
            {result.score != null && <span className={`pron-chip ${scoreTone(result.score)}`}>{t('tutor.s.corr.yourScore')}: {fmt(Math.round(result.score))}/100 · {t(`tutor.s.scoreLabel.${scoreTone(result.score)}`)}</span>}
            {result.score == null && result.match != null && <span className={`pron-chip ${result.match ? 'good' : 'weak'}`}>{result.match ? '✓' : '✗'}</span>}
            {result.words?.length > 0 && <span className="pron-words" dir="ltr">{result.words.map((w, i) => <span key={i} className={`pw ${scoreTone(w.accuracy)}`}>{w.word}</span>)}</span>}
          </span>
        )}
      </div>
    </div>
  );
}
