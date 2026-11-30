import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ExamType, ExamsOverview } from '../../shared/exams';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';

export const shortDate = (d: string, lang: 'ar' | 'en') => new Date(`${d}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short' });

/** Exams home: current stage + promotion rule, weekly / monthly exam cards, personal reviews, history. */
export default function ExamsPage() {
  const { t, fmt, lang } = useApp();
  const nav = useNavigate();
  const [d, setD] = useState<ExamsOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { call(bridge().exams.overview()).then(setD).catch((e: ApiError) => setError(e.code)); }, []);
  if (!d) {
    if (error === 'placement_required') return <div className="page"><div className="alert alert-warn row-between" data-testid="exams-need-placement"><span>{t('errors.placement_required')}</span><Link to="/placement" className="btn btn-primary">{t('dash.startPlacement')}</Link></div></div>;
    return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div> : <div className="boot"><div className="spinner" /></div>;
  }
  const start = async (type: ExamType) => {
    setBusy(type); setError('');
    try { const r = await call(bridge().exams.start(type)); nav(`/exams/${r.examId}`); } catch (e) { setError((e as ApiError).code); setBusy(''); }
  };

  return (
    <div className="page">
      <header className="page-head"><h1>{t('exams.title')}</h1><p className="muted">{t('exams.subtitle')}</p></header>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      <section className="card stage-card" data-testid="stage-card">
        <div className="stage-now">
          <small className="muted">{t('exams.stage')}</small>
          <strong data-testid="stage-title">{d.stage.title[lang]}</strong>
          <span className="tag tag-next">{d.stage.cefr}</span>
        </div>
        <span className="stage-arrow">{lang === 'ar' ? '←' : '→'}</span>
        <div className="stage-now next">
          <small className="muted">{t('exams.nextStage')}</small>
          {d.stage.next ? <><strong>{d.stage.next.title[lang]}</strong><span className="tag">{d.stage.next.cefr}</span></> : <strong>{t('exams.lastStage')}</strong>}
        </div>
        <p className="hint small stage-rule">🔒 {t('exams.stageRule', { o: d.passRules.overall, s: d.passRules.skill })}</p>
      </section>

      <div className="two-col">
        {(['weekly', 'monthly'] as const).map((type) => {
          const s = d[type];
          return (
            <section key={type} className="card exam-card" data-testid={`card-${type}`}>
              <div className="row">
                <span className={`stat-icon ${type === 'monthly' ? 'tone-bg-violet' : 'tone-bg-cyan'}`}><Icon name="test" /></span>
                <div className="flex1 min0"><h2 className="card-title flush">{t(`exams.types.${type}`)}</h2><p className="muted small">{t(`exams.typeInfo.${type}`)}</p></div>
              </div>
              <p className={`exam-status st-${s.status}`} data-testid={`status-${type}`}>{t(`exams.status.${s.status}`, { n: s.status === 'locked' ? s.daysLeft ?? 0 : s.pendingReviews ?? 0, d: shortDate(s.dueDate || d.today, lang) })}</p>
              {s.lastScore != null && <p className="small">{t('exams.lastScore', { s: fmt(s.lastScore) })} {s.lastPassed ? '✓' : '✗'}</p>}
              <div className="row">
                {s.status === 'available' && <button type="button" className="btn btn-primary btn-lg" onClick={() => start(type)} disabled={Boolean(busy)} data-testid={`start-${type}`}>{busy === type ? '…' : t('exams.start')}</button>}
                {s.status === 'retake_available' && <button type="button" className="btn btn-primary btn-lg" onClick={() => start(type)} disabled={Boolean(busy)} data-testid={`start-${type}`}>{t('exams.retake')}</button>}
                {s.status === 'in_progress' && <Link to={`/exams/${s.examId}`} className="btn btn-primary btn-lg" data-testid={`start-${type}`}>{t('exams.continue')}</Link>}
                {s.lastExamId && <Link to={`/exams/${s.lastExamId}`} className="btn btn-ghost" data-testid={`report-${type}`}>{t('exams.open')}</Link>}
              </div>
            </section>
          );
        })}
      </div>

      {d.reviews.length > 0 && (
        <section className="card" data-testid="pending-reviews">
          <h2 className="card-title">🎯 {t('exams.reviewsTitle')}</h2>
          <ul className="history-list">
            {d.reviews.map((r) => (
              <li key={r.id}><Link to={`/exams/review/${r.id}`} className="history-row" data-testid="review-link">
                <span className="flex1"><strong>{t('exams.reviewFor', { skill: t(`exams.skills.${r.skill}`) })}</strong> <small className="muted">· {t('exams.questionsN', { n: r.count })}</small></span>
                <span className="tag tag-next">{t('exams.startReview')}</span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" data-testid="exam-history">
        <div className="row-between"><h2 className="card-title"><Icon name="clock" /> {t('exams.history')}</h2><Link to="/progress" className="btn btn-ghost btn-sm">{t('nav.progress')}</Link></div>
        {d.history.length === 0 ? <p className="muted">{t('exams.noExams')}</p> : (
          <div className="table-scroll">
            <table className="viz-table">
              <thead><tr><th>{t('exams.date')}</th><th>{t('exams.type')}</th><th>{t('exams.score')}</th><th>{t('exams.result')}</th><th /></tr></thead>
              <tbody>
                {d.history.map((h) => (
                  <tr key={h.id} data-testid="history-item">
                    <td>{shortDate(h.date, lang)}</td>
                    <td>{t(`exams.typeShort.${h.type}`)} {h.retake && <span className="tag">{t('exams.retakeTag')}</span>}</td>
                    <td dir="ltr">{h.overall}%</td>
                    <td><span className={`res ${h.passed ? 'ok' : 'bad'}`}>{h.passed ? `✓ ${t('exams.passed')}` : `✗ ${t('exams.failed')}`}</span></td>
                    <td><Link to={`/exams/${h.id}`} className="link">{t('exams.open')}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
