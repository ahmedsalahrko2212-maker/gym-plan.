import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ExamAnswer, ExamDto } from '../../shared/exams';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import ExamItem from '../exams/ExamItem';
import ExamReport from '../exams/ExamReport';
import { stopVoice } from '../tutor/voice';

/** Taking an exam (answers saved in the database as you go; resumes at the first unanswered question) or its report. */
export default function ExamPage() {
  const id = Number(useParams().id);
  const { t, fmt } = useApp();
  const [exam, setExam] = useState<ExamDto | null>(null);
  const [pos, setPos] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = () => call(bridge().exams.get(id)).then((e) => {
    setExam(e);
    const first = e.items.findIndex((it) => !e.answers[it.idx]);
    setPos(first === -1 ? e.items.length - 1 : first);
  }).catch((e: ApiError) => setError(e.code));
  useEffect(() => { load(); return () => stopVoice(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!exam) return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/exams" className="btn btn-ghost">{t('exams.report.back')}</Link></div> : <div className="boot"><div className="spinner" /></div>;

  if (exam.status === 'completed') {
    return (
      <div className="page">
        <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
        <header className="page-head"><h1>{t(`exams.types.${exam.type}`)}</h1></header>
        <ExamReport exam={exam} />
      </div>
    );
  }

  const items = exam.items;
  const it = items[pos];
  const answered = items.filter((x) => exam.answers[x.idx]).length;
  const unanswered = items.filter((x) => !exam.answers[x.idx]);
  const setAnswer = (idx: number, a: ExamAnswer) => setExam((e) => e && ({ ...e, answers: { ...e.answers, [idx]: a } }));
  const choose = async (choice: number) => {
    setError(''); setAnswer(it.idx, { choice });
    try { await call(bridge().exams.answer(id, it.idx, { choice })); } catch (e) { setError((e as ApiError).code); }
  };
  const record = async (wav: Uint8Array) => {
    setError('');
    try { setAnswer(it.idx, (await call(bridge().exams.speak(id, it.idx, wav))).saved); } catch (e) { setError((e as ApiError).code); }
  };
  const skip = async () => {
    setError('');
    try { setAnswer(it.idx, (await call(bridge().exams.answer(id, it.idx, { skip: true }))).saved); } catch (e) { setError((e as ApiError).code); }
  };
  const submit = async () => {
    setBusy(true); setError('');
    try { await call(bridge().exams.submit(id)); setConfirm(false); await load(); document.querySelector('.main')?.scrollTo({ top: 0 }); } catch (e) { setError((e as ApiError).code); } finally { setBusy(false); }
  };
  const skillOrder = [...new Set(items.map((x) => x.skill))];

  return (
    <div className="page narrow">
      <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
      <header className="page-head"><h1>{t(`exams.types.${exam.type}`)}</h1></header>
      <div className="exam-sections" role="tablist">
        {skillOrder.map((s) => {
          const xs = items.filter((x) => x.skill === s);
          const n = xs.filter((x) => exam.answers[x.idx]).length;
          return (
            <button key={s} type="button" role="tab" aria-selected={it.skill === s} className={`exam-sec ${it.skill === s ? 'active' : ''} ${n === xs.length ? 'done' : ''}`} onClick={() => setPos(items.indexOf(xs[0]))} data-testid={`sec-${s}`}>
              {t(`exams.skills.${s}`)} <small dir="ltr">{n}/{xs.length}</small>
            </button>
          );
        })}
      </div>
      <div className="row-between"><span className="tag tag-next">{t(`exams.skills.${it.skill}`)}</span><span className="muted" data-testid="exam-counter">{t('exams.take.questionOf', { n: fmt(pos + 1), t: fmt(items.length) })}</span></div>
      <div className="bar"><span style={{ inlineSize: `${(answered / items.length) * 100}%` }} /></div>
      <div className="card exam-q">
        <ExamItem key={it.idx} item={it} value={exam.answers[it.idx]} onChoose={choose} onRecord={record} onSkip={skip} voice={exam.speech} />
      </div>
      {error && <div className="alert alert-error" data-testid="exam-error">{t(`errors.${error}`)}</div>}
      {confirm ? (
        <div className="card confirm-card" data-testid="confirm-submit">
          <strong>{t('exams.take.confirmTitle')}</strong><p className="muted">{t('exams.take.confirm')}</p>
          <div className="row"><button type="button" className="btn btn-primary" onClick={submit} disabled={busy} data-testid="confirm-yes">{busy ? '…' : t('exams.take.yesSubmit')}</button><button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>{t('exams.take.cancel')}</button></div>
        </div>
      ) : (
        <div className="row-between">
          <button type="button" className="btn btn-ghost" disabled={pos === 0} onClick={() => setPos(pos - 1)} data-testid="exam-prev">{t('exams.take.prev')}</button>
          {pos < items.length - 1
            ? <button type="button" className="btn btn-primary" onClick={() => setPos(pos + 1)} data-testid="exam-next">{t('exams.take.next')}</button>
            : <button type="button" className="btn btn-primary" onClick={() => setConfirm(true)} disabled={unanswered.length > 0} data-testid="exam-submit">{t('exams.take.submit')}</button>}
        </div>
      )}
      {pos === items.length - 1 && unanswered.length > 0 && (
        <p className="hint center" data-testid="unanswered">{t('exams.take.unanswered', { n: unanswered.length })} — <button type="button" className="link" onClick={() => setPos(items.indexOf(unanswered[0]))} data-testid="go-unanswered">{t('exams.take.goTo')}</button></p>
      )}
      <p className="hint center small">{t('exams.take.saved')}</p>
    </div>
  );
}
