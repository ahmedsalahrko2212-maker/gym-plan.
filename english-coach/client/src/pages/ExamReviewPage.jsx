import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import ExamItem from '../exams/ExamItem.jsx';
import { recognizeWav, stopVoice } from '../tutor/audio.js';

/** Personalised review for a failed skill: immediate feedback, done at ≥ 80 %. */
export default function ExamReviewPage() {
  const { id } = useParams();
  const { t, pick } = useI18n();
  const [rv, setRv] = useState(null);
  const [voice, setVoice] = useState('browser');
  const [pos, setPos] = useState(0);
  const [fb, setFb] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const load = () => api('GET', `/api/exams/reviews/${id}`).then((r) => { setRv(r.review); setVoice(r.speech); setPos(0); setFb({}); }).catch((e) => setError(e.code));
  useEffect(() => { load(); return () => stopVoice(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error && !rv) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!rv) return <div className="center-block"><div className="spinner" /></div>;

  const skill = t(`exams.skills.${rv.skill}`);
  const it = rv.items[pos];
  const last = pos === rv.items.length - 1;
  const answer = async (payload) => {
    setError('');
    try {
      const r = await api('POST', `/api/exams/reviews/${id}/answer`, { idx: it.idx, ...payload });
      setFb((f) => ({ ...f, [it.idx]: { ...r, ...payload } }));
    } catch (e) { setError(e.code); }
  };
  const speak = async (p) => {
    if (p.skip) return;
    if (p.wav) { const out = await recognizeWav(p.wav, it.ref); return answer({ score: out.pronunciation?.pronScore ?? 0, transcript: out.text }); }
    return answer({ transcript: p.transcript });
  };
  const finish = async () => {
    try { setResult(await api('POST', `/api/exams/reviews/${id}/finish`, { today: today() })); } catch (e) { setError(e.code); }
  };

  if (result || rv.status === 'done') {
    const done = rv.status === 'done' || result.done;
    return (
      <div className="page narrow">
        <div className="card result-card" data-testid="review-result">
          <div className="result-badge">{done ? '🎉' : '↻'}</div>
          <h2>{done ? t('exams.review.done', { s: result?.score ?? rv.score }) : t('exams.review.notYet', { s: result.score, r: result.required })}</h2>
          <div className="row-gap">
            {!done && <button type="button" className="btn btn-primary" onClick={() => { setResult(null); load(); }} data-testid="review-retry">{t('exams.review.tryAgain')}</button>}
            <Link to="/exams" className="btn btn-ghost">{t('exams.report.back')}</Link>
          </div>
        </div>
      </div>
    );
  }

  const f = fb[it.idx];
  return (
    <div className="page narrow">
      <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
      <h1 className="page-title">{t('exams.review.title', { skill })}</h1>
      <p className="muted">{t('exams.review.intro')}</p>
      <p className="hint">💡 {pick(rv.recommendation.advice)}</p>
      <div className="test-head"><span className="muted" data-testid="review-counter">{t('exams.take.questionOf', { n: pos + 1, t: rv.items.length })}</span></div>
      <div className="bar test-bar"><span style={{ width: `${(Object.keys(fb).length / rv.items.length) * 100}%` }} /></div>
      <div className="card">
        <ExamItem key={it.idx} item={it} value={f ? { choice: f.choice, score: f.score, transcript: f.transcript } : undefined} correct={f && it.kind !== 'speak' ? f.answer : undefined}
          onChoose={(choice) => !f && answer({ choice })} onSpeak={speak} voice={voice} disabled={Boolean(f) && it.kind !== 'speak'} />
        {f && <div className={`alert ${f.correct ? 'alert-success' : 'alert-error'}`} data-testid="review-feedback">{f.correct ? t('exams.review.correct') : t('exams.review.wrong')}</div>}
      </div>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      <div className="test-nav">
        <button type="button" className="btn btn-ghost" disabled={pos === 0} onClick={() => setPos(pos - 1)}>{t('exams.take.prev')}</button>
        {last
          ? <button type="button" className="btn btn-primary" disabled={Object.keys(fb).length < rv.items.length} onClick={finish} data-testid="review-finish">{t('exams.review.finish')}</button>
          : <button type="button" className="btn btn-primary" disabled={!f} onClick={() => setPos(pos + 1)} data-testid="review-next">{t('exams.take.next')}</button>}
      </div>
    </div>
  );
}
