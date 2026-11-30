import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ReviewAnswerResult, ReviewDto } from '../../shared/exams';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import ExamItem from '../exams/ExamItem';
import { stopVoice } from '../tutor/voice';

/** Personalised review for a failed skill: immediate feedback; done at ≥ 80 % (then the exam can be retaken). */
export default function ExamReviewPage() {
  const id = Number(useParams().id);
  const { t, lang, fmt } = useApp();
  const [rv, setRv] = useState<ReviewDto | null>(null);
  const [pos, setPos] = useState(0);
  const [fb, setFb] = useState<Record<number, ReviewAnswerResult & { choice?: number; skipped?: boolean }>>({});
  const [result, setResult] = useState<{ score: number; done: boolean; required: number } | null>(null);
  const [error, setError] = useState('');

  const load = () => call(bridge().exams.review(id)).then((r) => { setRv(r); setPos(0); setFb({}); }).catch((e: ApiError) => setError(e.code));
  useEffect(() => { load(); return () => stopVoice(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rv) return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div> : <div className="boot"><div className="spinner" /></div>;

  const skill = t(`exams.skills.${rv.skill}`);
  if (result || rv.status === 'done') {
    const done = rv.status === 'done' || result!.done;
    return (
      <div className="page narrow">
        <div className="card center result-card" data-testid="review-result">
          <div className="result-badge">{done ? '🎉' : '↻'}</div>
          <h2>{done ? t('exams.review.done', { s: fmt(result?.score ?? rv.score ?? 100) }) : t('exams.review.notYet', { s: fmt(result!.score), r: result!.required })}</h2>
          <div className="row center-row mt">
            {!done && <button type="button" className="btn btn-primary" onClick={() => { setResult(null); load(); }} data-testid="review-retry">{t('exams.review.tryAgain')}</button>}
            <Link to="/exams" className="btn btn-ghost" data-testid="review-back">{t('exams.report.back')}</Link>
          </div>
        </div>
      </div>
    );
  }

  const it = rv.items[pos];
  const f = fb[it.idx];
  const last = pos === rv.items.length - 1;
  const doneCount = Object.keys(fb).length;
  const choose = async (choice: number) => {
    if (f) return;
    setError('');
    try { const r = await call(bridge().exams.reviewAnswer(id, it.idx, { choice })); setFb((x) => ({ ...x, [it.idx]: { ...r, choice } })); } catch (e) { setError((e as ApiError).code); }
  };
  const record = async (wav: Uint8Array) => {
    setError('');
    try { const r = await call(bridge().exams.reviewSpeak(id, it.idx, wav)); setFb((x) => ({ ...x, [it.idx]: r })); } catch (e) { setError((e as ApiError).code); }
  };
  // without Azure a speaking item can't be scored: it is left out of the review score (the main process does the same)
  const skipSpeak = () => setFb((x) => ({ ...x, [it.idx]: { correct: false, answer: null, skipped: true } }));
  const finish = async () => {
    setError('');
    try { setResult(await call(bridge().exams.reviewFinish(id))); } catch (e) { setError((e as ApiError).code); }
  };

  return (
    <div className="page narrow">
      <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
      <header className="page-head"><h1>{t('exams.review.title', { skill })}</h1><p className="muted">{t('exams.review.intro')}</p></header>
      <p className="hint">💡 {rv.recommendation.advice[lang]}</p>
      <div className="row-between"><span /><span className="muted" data-testid="review-counter">{t('exams.take.questionOf', { n: fmt(pos + 1), t: fmt(rv.items.length) })}</span></div>
      <div className="bar"><span style={{ inlineSize: `${(doneCount / rv.items.length) * 100}%` }} /></div>
      <div className="card exam-q">
        <ExamItem key={it.idx} item={it} value={f ? { choice: f.choice, score: f.score, transcript: f.transcript } : undefined} correct={f && it.kind !== 'speak' ? f.answer ?? undefined : undefined}
          onChoose={choose} onRecord={record} onSkip={rv.speech === 'local' ? skipSpeak : undefined} voice={rv.speech} disabled={Boolean(f) && it.kind !== 'speak'} />
        {f && !f.skipped && <div className={`alert ${f.correct ? 'alert-ok' : 'alert-error'}`} data-testid="review-feedback">{f.correct ? t('exams.review.correct') : t('exams.review.wrong')}</div>}
        {f?.skipped && <div className="alert alert-warn">{t('exams.review.speakSkipped')}</div>}
      </div>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      <div className="row-between">
        <button type="button" className="btn btn-ghost" disabled={pos === 0} onClick={() => setPos(pos - 1)}>{t('exams.take.prev')}</button>
        {last
          ? <button type="button" className="btn btn-primary" disabled={doneCount < rv.items.length} onClick={finish} data-testid="review-finish">{t('exams.review.finish')}</button>
          : <button type="button" className="btn btn-primary" disabled={!f} onClick={() => setPos(pos + 1)} data-testid="review-next">{t('exams.take.next')}</button>}
      </div>
    </div>
  );
}
