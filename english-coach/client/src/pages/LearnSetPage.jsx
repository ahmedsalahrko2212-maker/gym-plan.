import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import WordCard from '../words/WordCard.jsx';
import WordQuestion from '../words/WordQuestion.jsx';
import { useDraft } from '../daily/useDraft.js';
import { stopSpeaking } from '../speech.js';

export default function LearnSetPage() {
  const { t, pick } = useI18n();
  const [set, setSet] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('POST', '/api/words/sets/today', { today: today() }).then((r) => setSet(r.set)).catch((e) => setError(e.code));
    return () => stopSpeaking();
  }, []);

  if (error) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/words" className="btn btn-ghost">{t('words.learn.back')}</Link></div>;
  if (!set) return <div className="center-block"><div className="spinner" /></div>;

  return (
    <div className="page narrow">
      <Link to="/words" className="back-link">← {t('words.learn.back')}</Link>
      <div className="row-between">
        <h1 className="page-title">{t('words.today.title')}</h1>
        <span className="chip">{t('words.today.setNo', { n: set.setNo })} · {set.topic?.icon} {pick(set.topic?.title)}</span>
      </div>
      {set.status === 'completed'
        ? <SetResult result={set.result} />
        : <SetFlow key={set.id} set={set} onFinished={(result) => setSet({ ...set, status: 'completed', result })} />}
    </div>
  );
}

function SetFlow({ set, onFinished }) {
  const { t, fmt } = useI18n();
  const prefix = `ec_set_${set.id}`;
  const [phase, setPhase] = useDraft(`${prefix}_phase`, 'cards');
  const [idx, setIdx] = useDraft(`${prefix}_idx`, 0);
  const [viewed, setViewed] = useDraft(`${prefix}_viewed`, [0]);
  const [questions, setQuestions] = useState(null);
  const [answers, setAnswers] = useDraft(`${prefix}_answers`, []);
  const [qi, setQi] = useDraft(`${prefix}_qi`, 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const words = set.words;

  useEffect(() => {
    if (phase === 'quiz' && !questions) api('GET', `/api/words/sets/${set.id}/quiz`).then((r) => setQuestions(r.questions)).catch((e) => setError(e.code));
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (n) => { setIdx(n); setViewed((v) => (v.includes(n) ? v : [...v, n])); stopSpeaking(); };
  const allViewed = words.every((_, i) => viewed.includes(i));

  if (phase === 'cards') {
    const w = words[idx];
    return (
      <>
        <div className="dots">
          {words.map((x, i) => (
            <button key={x.id} type="button" className={`dot ${i === idx ? 'cur' : ''} ${viewed.includes(i) ? 'seen' : ''}`} onClick={() => go(i)} aria-label={x.en} />
          ))}
        </div>
        <p className="muted center" data-testid="card-of">{t('words.learn.cardOf', { n: idx + 1, t: words.length })}</p>
        <div className="card"><WordCard word={w} /></div>
        <div className="test-nav">
          <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => go(idx - 1)}>{t('words.learn.prev')}</button>
          {idx < words.length - 1
            ? <button type="button" className="btn btn-primary" onClick={() => go(idx + 1)} data-testid="card-next">{t('words.learn.next')}</button>
            : <button type="button" className="btn btn-primary" disabled={!allViewed} onClick={() => { stopSpeaking(); setPhase('quiz'); }} data-testid="start-quiz">{t('words.learn.startQuiz')}</button>}
        </div>
        {idx === words.length - 1 && !allViewed && <p className="hint center">{t('words.learn.viewAll')}</p>}
      </>
    );
  }

  // quiz
  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!questions) return <div className="center-block"><div className="spinner" /></div>;
  const q = questions[Math.min(qi, questions.length - 1)];
  const cur = answers[qi];
  const last = qi === questions.length - 1;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api('POST', `/api/words/sets/${set.id}/quiz`, { today: today(), answers });
      onFinished(r.result);
    } catch (e) { setError(e.code); } finally { setBusy(false); }
  };

  return (
    <>
      <h2 className="section-title"><Icon name="test" /> {t('words.learn.quizTitle')}</h2>
      <div className="test-head"><span className="muted" data-testid="quiz-counter">{t('words.learn.questionOf', { n: fmt(qi + 1), t: fmt(questions.length) })}</span></div>
      <div className="bar test-bar"><span style={{ width: `${(answers.filter((a) => a !== null && a !== undefined).length / questions.length) * 100}%` }} /></div>
      <div className="card"><WordQuestion key={q.qid} q={q} value={cur} onChange={(v) => setAnswers((a) => { const n = [...a]; n[qi] = v; return n; })} /></div>
      <div className="test-nav">
        <button type="button" className="btn btn-ghost" disabled={qi === 0} onClick={() => setQi(qi - 1)}>{t('words.learn.prev')}</button>
        {last
          ? <button type="button" className="btn btn-primary" disabled={cur === undefined || cur === null || busy} onClick={submit} data-testid="quiz-submit">{t('words.learn.submit')}</button>
          : <button type="button" className="btn btn-primary" disabled={cur === undefined || cur === null} onClick={() => setQi(qi + 1)} data-testid="quiz-next">{t('words.learn.next')}</button>}
      </div>
    </>
  );
}

function SetResult({ result }) {
  const { t } = useI18n();
  const missed = result.perWord.filter((p) => !p.correct);
  return (
    <div className="card result-card" data-testid="set-result">
      <div className="result-badge">{Math.round((result.score / result.total) * 100)}%</div>
      <h2>{t('words.learn.resultTitle')}</h2>
      <p className="score" data-testid="set-score">{t('words.learn.score', { s: result.score, t: result.total })}</p>
      <ul className="result-words">
        {result.perWord.map((p) => (
          <li key={p.id} className={p.correct ? 'ok' : 'bad'} data-testid="result-word">
            <span>{p.correct ? '✓' : '✗'}</span><strong dir="ltr">{p.en}</strong><span className="muted">{p.ar}</span>
          </li>
        ))}
      </ul>
      <div className="alert alert-success">{t('words.learn.added')}</div>
      {missed.length > 0 && <p className="hint">{t('words.learn.missedNote')}</p>}
      <div className="row-gap">
        {missed.length > 0 && <Link to="/words/review" className="btn btn-primary" data-testid="go-review">{t('words.learn.goReview')}</Link>}
        <Link to="/words/notebook" className="btn btn-ghost" data-testid="go-notebook">{t('words.learn.goNotebook')}</Link>
        <Link to="/words" className="btn btn-ghost">{t('words.learn.back')}</Link>
      </div>
    </div>
  );
}
