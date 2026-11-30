import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, speak, canSpeak } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useAuth } from '../AuthContext.jsx';
import Icon from '../components/Icon.jsx';

const DRAFT = 'ec_placement_draft';
const DONT_KNOW = -1;

function loadDraft(userId) {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
    return d && d.userId === userId ? d : null;
  } catch { return null; }
}

export default function PlacementPage() {
  const { t, pick, fmt } = useI18n();
  const { user, refresh } = useAuth();
  const [bank, setBank] = useState(null);
  const [previous, setPrevious] = useState(undefined);
  const [phase, setPhase] = useState('intro'); // intro | test | submitting | result
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('GET', '/api/placement/questions'), api('GET', '/api/placement/result')])
      .then(([qs, res]) => { setBank(qs); setPrevious(res.result ? res : null); })
      .catch((e) => setError(t(`errors.${e.code}`)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist progress so a refresh doesn't lose answers.
  useEffect(() => {
    if (phase !== 'test') return;
    try { localStorage.setItem(DRAFT, JSON.stringify({ userId: user.id, idx, answers })); } catch { /* ignore */ }
  }, [phase, idx, answers, user.id]);

  const sectionTitle = useMemo(() => Object.fromEntries((bank?.sections || []).map((s) => [s.id, s.title])), [bank]);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!bank || previous === undefined) return <div className="center-block"><div className="spinner" /></div>;

  const qs = bank.questions;
  const q = qs[idx];

  const begin = () => {
    const draft = loadDraft(user.id);
    if (draft) { setAnswers(draft.answers); setIdx(Math.min(draft.idx, qs.length - 1)); } else { setAnswers({}); setIdx(0); }
    setPhase('test');
  };

  const submit = async () => {
    setPhase('submitting');
    const payload = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v === DONT_KNOW ? null : v]));
    try {
      const res = await api('POST', '/api/placement/submit', { answers: payload });
      try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
      setOutcome(res);
      setPhase('result');
      refresh();
    } catch (e) {
      setError(t(`errors.${e.code}`));
      setPhase('test');
    }
  };

  if (phase === 'intro') {
    return (
      <div className="page narrow">
        <h1 className="page-title">{t('placement.title')}</h1>
        <div className="card">
          <p className="lead">{t('placement.intro')}</p>
          <h3 className="section-title">{t('placement.sectionsTitle')}</h3>
          <ul className="section-list">
            {bank.sections.map((s, i) => (
              <li key={s.id}><span className="num">{fmt(i + 1)}</span>{pick(s.title)}
                <small className="muted"> · {fmt(qs.filter((x) => x.section === s.id).length)}</small></li>
            ))}
          </ul>
          <button className="btn btn-primary btn-lg btn-block" onClick={begin} data-testid="start-test">{t('placement.start')}</button>
        </div>
        {previous && (
          <div className="card" data-testid="previous-result">
            <h3 className="section-title">{t('placement.lastResult')}</h3>
            <p><strong>{pick(previous.result.levelInfo)}</strong> ({previous.result.levelInfo.cefr}) — {t('placement.score')}: {fmt(previous.result.score)}/{fmt(previous.result.maxScore)}</p>
          </div>
        )}
      </div>
    );
  }

  if (phase === 'submitting') {
    return <div className="center-block"><div className="spinner" /><p>{t('placement.submitting')}</p></div>;
  }

  if (phase === 'result') {
    const { result, path } = outcome;
    const stage = path.stages[path.currentStageIndex];
    return (
      <div className="page narrow">
        <div className="card result-card" data-testid="result">
          <div className="result-badge">{result.levelInfo.cefr}</div>
          <p className="muted">{t('placement.yourLevel')}</p>
          <h1 data-testid="result-level">{pick(result.levelInfo)}</h1>
          <p className="score">{t('placement.score')}: <strong>{fmt(result.score)}</strong> / {fmt(result.maxScore)}</p>
          <h3 className="section-title">{t('placement.bySection')}</h3>
          <div className="section-scores">
            {bank.sections.map((s) => {
              const sc = result.sections[s.id];
              const pct = sc.total ? Math.round((sc.correct / sc.total) * 100) : 0;
              return (
                <div key={s.id} className="section-score">
                  <div className="row"><span>{pick(s.title)}</span><span>{fmt(sc.correct)}/{fmt(sc.total)}</span></div>
                  <div className="bar"><span style={{ width: `${pct}%` }} /></div>
                </div>
              );
            })}
          </div>
          <div className="alert alert-success">
            <strong>{t('placement.pathReady')}</strong><br />
            {t('placement.startStage')} <strong>{pick(stage.title)}</strong> ({stage.cefr})
          </div>
          <Link to="/dashboard" className="btn btn-primary btn-lg btn-block" data-testid="go-dashboard">{t('placement.goDashboard')}</Link>
        </div>
      </div>
    );
  }

  // phase === 'test'
  const chosen = answers[q.id];
  const choose = (v) => setAnswers((a) => ({ ...a, [q.id]: v }));
  const last = idx === qs.length - 1;
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="page narrow">
      <div className="test-head">
        <span className="chip">{pick(sectionTitle[q.section])}</span>
        <span className="muted" data-testid="q-counter">{t('placement.questionOf', { n: idx + 1, t: qs.length })}</span>
      </div>
      <div className="bar test-bar"><span style={{ width: `${(answeredCount / qs.length) * 100}%` }} /></div>

      <div className="card question-card" data-testid="question" data-qid={q.id}>
        <h2 className="q-prompt">{pick(q.prompt)}</h2>
        {q.type === 'listen' && <ListenBox text={q.audio} t={t} />}
        {q.text && <div className="q-text" dir="ltr">{q.text}</div>}
        <div className="options">
          {q.options.map((o, i) => (
            <button key={i} type="button" className={`option ${chosen === i ? 'selected' : ''}`} onClick={() => choose(i)} dir="auto" data-testid="option">
              <span className="opt-key">{String.fromCharCode(65 + i)}</span><span>{o}</span>
            </button>
          ))}
          <button type="button" className={`option option-dk ${chosen === DONT_KNOW ? 'selected' : ''}`} onClick={() => choose(DONT_KNOW)} data-testid="dont-know">
            <span className="opt-key">?</span><span>{t('placement.dontKnow')}</span>
          </button>
        </div>
      </div>

      <div className="test-nav">
        <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>{t('placement.back')}</button>
        {last ? (
          <button type="button" className="btn btn-primary" disabled={chosen === undefined || answeredCount < qs.length} onClick={submit} data-testid="finish">{t('placement.finish')}</button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={chosen === undefined} onClick={() => setIdx(idx + 1)} data-testid="next">{t('placement.next')}</button>
        )}
      </div>
      {chosen === undefined && <p className="hint center">{t('placement.answerRequired')}</p>}
    </div>
  );
}

function ListenBox({ text, t }) {
  const ok = canSpeak();
  // Auto-play once when the question appears.
  useEffect(() => { if (ok) { const id = setTimeout(() => speak(text), 300); return () => clearTimeout(id); } return undefined; }, [text, ok]);
  if (!ok) return <div className="alert alert-warn">{t('placement.noAudio')}</div>;
  return (
    <div className="listen-box">
      <button type="button" className="btn btn-listen" onClick={() => speak(text)} data-testid="play-audio"><Icon name="speaker" size={26} /> {t('placement.play')}</button>
      <button type="button" className="btn btn-ghost" onClick={() => speak(text, 0.6)}>🐢 {t('placement.playSlow')}</button>
    </div>
  );
}
