import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import ExamItem from '../exams/ExamItem.jsx';
import ExamReport from '../exams/ExamReport.jsx';
import { stopVoice } from '../tutor/audio.js';

export default function ExamPage() {
  const { id } = useParams();
  const { t, fmt } = useI18n();
  const [exam, setExam] = useState(null);
  const [voice, setVoice] = useState('browser');
  const [pos, setPos] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api('GET', `/api/exams/${id}`).then((r) => {
    setExam(r.exam); setVoice(r.speech);
    // resume at the first unanswered question
    const first = r.exam.items.findIndex((it) => !r.exam.answers[it.idx]);
    setPos(first === -1 ? r.exam.items.length - 1 : first);
  }).catch((e) => setError(e.code));
  useEffect(() => { load(); return () => stopVoice(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !exam) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!exam) return <div className="center-block"><div className="spinner" /></div>;

  if (exam.status === 'completed') {
    return (
      <div className="page">
        <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
        <h1 className="page-title">{t(`exams.types.${exam.type}`)}</h1>
        <ExamReport exam={exam} />
      </div>
    );
  }

  const items = exam.items;
  const it = items[pos];
  const answered = items.filter((x) => exam.answers[x.idx]).length;
  const unanswered = items.filter((x) => !exam.answers[x.idx]);
  const setAnswer = (idx, a) => setExam((e) => ({ ...e, answers: { ...e.answers, [idx]: a } }));

  const choose = async (choice) => {
    setError('');
    setAnswer(it.idx, { choice });
    try { await api('POST', `/api/exams/${id}/answer`, { idx: it.idx, choice }); } catch (e) { setError(e.code); }
  };
  const speakAnswer = async (payload) => {
    setError('');
    try {
      let saved;
      if (payload.wav) {
        const res = await fetch(`/api/exams/${id}/speech/${it.idx}`, { method: 'POST', body: payload.wav, headers: { 'content-type': 'audio/wav' }, credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok) throw Object.assign(new Error(), { code: data.error });
        saved = data.saved;
      } else {
        saved = (await api('POST', `/api/exams/${id}/answer`, { idx: it.idx, ...payload })).saved;
      }
      setAnswer(it.idx, saved);
    } catch (e) { setError(e.code || 'speech_failed'); }
  };
  const submit = async () => {
    if (!window.confirm(t('exams.take.confirm'))) return;
    setBusy(true); setError('');
    try {
      await api('POST', `/api/exams/${id}/submit`, { today: today() });
      await load();
      window.scrollTo({ top: 0 });
    } catch (e) { setError(e.code); } finally { setBusy(false); }
  };

  const skillOrder = [...new Set(items.map((x) => x.skill))];
  return (
    <div className="page narrow">
      <Link to="/exams" className="back-link">← {t('exams.report.back')}</Link>
      <h1 className="page-title">{t(`exams.types.${exam.type}`)}</h1>
      <div className="exam-sections" role="tablist">
        {skillOrder.map((s) => {
          const xs = items.filter((x) => x.skill === s);
          const n = xs.filter((x) => exam.answers[x.idx]).length;
          return (
            <button key={s} type="button" className={`exam-sec ${it.skill === s ? 'active' : ''} ${n === xs.length ? 'done' : ''}`} onClick={() => setPos(items.indexOf(xs[0]))} data-testid={`sec-${s}`}>
              {t(`exams.skills.${s}`)} <small dir="ltr">{n}/{xs.length}</small>
            </button>
          );
        })}
      </div>
      <div className="test-head"><span className="chip">{t(`exams.skills.${it.skill}`)}</span><span className="muted" data-testid="exam-counter">{t('exams.take.questionOf', { n: fmt(pos + 1), t: fmt(items.length) })}</span></div>
      <div className="bar test-bar"><span style={{ width: `${(answered / items.length) * 100}%` }} /></div>
      <div className="card"><ExamItem key={it.idx} item={it} value={exam.answers[it.idx]} onChoose={choose} onSpeak={speakAnswer} voice={voice} /></div>
      {error && <div className="alert alert-error" data-testid="exam-error">{t(`errors.${error}`)}</div>}
      <div className="test-nav">
        <button type="button" className="btn btn-ghost" disabled={pos === 0} onClick={() => setPos(pos - 1)}>{t('exams.take.prev')}</button>
        {pos < items.length - 1
          ? <button type="button" className="btn btn-primary" onClick={() => setPos(pos + 1)} data-testid="exam-next">{t('exams.take.next')}</button>
          : <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || unanswered.length > 0} data-testid="exam-submit">{t('exams.take.submit')}</button>}
      </div>
      {pos === items.length - 1 && unanswered.length > 0 && (
        <p className="hint center">{t('exams.take.unanswered', { n: unanswered.length })} — <button type="button" className="link" onClick={() => setPos(items.indexOf(unanswered[0]))}>{t('exams.take.goTo')}</button></p>
      )}
      <p className="hint center small">{t('exams.take.saved')}</p>
    </div>
  );
}
