import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { ScoreLine, ChartTable } from '../charts/Charts.jsx';

export const SKILLS = ['listening', 'vocabulary', 'sentences', 'conversation', 'pronunciation', 'expressions'];
export const shortDate = (d, lang) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short' });

export default function ExamsPage() {
  const { t, pick, fmt, lang } = useI18n();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [asTable, setAsTable] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => { api('GET', `/api/exams?today=${today()}`).then(setD).catch((e) => setError(e.code)); }, []);
  if (error && !d) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!d) return <div className="center-block"><div className="spinner" /></div>;

  const start = async (type) => {
    setBusy(type); setError('');
    try { const r = await api('POST', '/api/exams', { type, today: today() }); nav(`/exams/${r.examId}`); } catch (e) { setError(e.code); setBusy(''); }
  };

  const history = [...d.history].reverse(); // oldest → newest for charts
  const done = d.history.length;
  const passRate = done ? Math.round((d.history.filter((h) => h.passed).length / done) * 100) : null;
  const best = done ? Math.max(...d.history.map((h) => h.overall)) : null;
  const markerLabels = { weekly: t('exams.weeklyMarker'), monthly: t('exams.monthlyMarker') };
  const pts = history.map((h) => ({ label: `${shortDate(h.date, lang)} · ${t(`exams.typeShort.${h.type}`)}`, short: shortDate(h.date, lang), value: h.overall, kind: h.type }));

  return (
    <div className="page">
      <h1 className="page-title">{t('exams.title')}</h1>
      <p className="muted">{t('exams.subtitle')}</p>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      <section className="card stage-card" data-testid="stage-card">
        <div className="stage-now">
          <small className="muted">{t('exams.stage')}</small>
          <strong data-testid="stage-title">{pick(d.stage.title)}</strong>
          <span className="chip">{d.stage.cefr}</span>
        </div>
        <span className="stage-arrow flip-rtl">→</span>
        <div className="stage-now next">
          <small className="muted">{t('exams.nextStage')}</small>
          {d.stage.next ? <><strong>{pick(d.stage.next.title)}</strong><span className="chip chip-soft">{d.stage.next.cefr}</span></> : <strong>{t('exams.lastStage')}</strong>}
        </div>
        <p className="hint small stage-rule">🔒 {t('exams.stageRule', { o: d.passRules.overall, s: d.passRules.skill })}</p>
      </section>

      <div className="two-col">
        {['weekly', 'monthly'].map((type) => {
          const s = d[type];
          return (
            <section key={type} className="card action-card" data-testid={`card-${type}`}>
              <div className={`ac-icon ${type === 'monthly' ? 'alt' : ''}`}><Icon name="test" size={26} /></div>
              <h2>{t(`exams.types.${type}`)}</h2>
              <p className="muted" data-testid={`status-${type}`}>{t(`exams.status.${s.status}`, { n: s.status === 'locked' ? s.daysLeft : s.pendingReviews, d: shortDate(s.dueDate || d.today, lang) })}</p>
              {s.lastScore != null && <p className="small">{t('exams.lastScore', { s: fmt(s.lastScore) })} {s.lastPassed ? '✓' : '✗'}</p>}
              {s.status === 'available' && <button type="button" className="btn btn-primary btn-lg" onClick={() => start(type)} disabled={Boolean(busy)} data-testid={`start-${type}`}>{t('exams.start')}</button>}
              {s.status === 'retake_available' && <button type="button" className="btn btn-primary btn-lg" onClick={() => start(type)} disabled={Boolean(busy)} data-testid={`start-${type}`}>{t('exams.retake')}</button>}
              {s.status === 'in_progress' && <Link to={`/exams/${s.examId}`} className="btn btn-primary btn-lg" data-testid={`start-${type}`}>{t('exams.continue')}</Link>}
              {s.lastExamId && <Link to={`/exams/${s.lastExamId}`} className="link small">{t('exams.open')} →</Link>}
            </section>
          );
        })}
      </div>

      {d.reviews.length > 0 && (
        <section className="card review-list" data-testid="pending-reviews">
          <h3 className="section-title">🎯 {t('exams.reviewsTitle')}</h3>
          {d.reviews.map((r) => (
            <Link key={r.id} to={`/exams/review/${r.id}`} className="history-row" data-testid="review-link">
              <span className="flex1"><strong>{t('exams.reviewFor', { skill: t(`exams.skills.${r.skill}`) })}</strong> <small className="muted">· {t('exams.questionsN', { n: r.count })}</small></span>
              <span className="chip">{t('exams.startReview')}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="card viz-root" data-testid="progress">
        <div className="row-between">
          <h3 className="section-title"><Icon name="chart" /> {t('exams.progress')}</h3>
          {done > 0 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsTable((v) => !v)} data-testid="toggle-table">{asTable ? t('exams.chart') : t('exams.table')}</button>}
        </div>
        {done === 0 ? <p className="muted">{t('exams.noExams')}</p> : (<>
          <div className="stats-grid three">
            <Tile label={t('exams.passRate')} value={`${fmt(passRate)}%`} testid="pass-rate" />
            <Tile label={t('exams.examsTaken')} value={fmt(done)} />
            <Tile label={t('exams.bestScore')} value={`${fmt(best)}%`} />
          </div>
          {asTable ? (
            <ChartTable head={[t('exams.date'), t('exams.type'), ...SKILLS.map((s) => t(`exams.skills.${s}`)), t('exams.score')]}
              rows={history.map((h) => [shortDate(h.date, lang), t(`exams.typeShort.${h.type}`), ...SKILLS.map((s) => { const x = h.sections?.find((y) => y.skill === s); return x?.assessed ? `${x.score}%` : '—'; }), `${h.overall}%`])} />
          ) : (<>
            <h4 className="chart-title">{t('exams.overallChart')}</h4>
            <ScoreLine points={pts} passValue={d.passRules.overall} passLabel={t('exams.passLine', { n: d.passRules.overall })} markerLabels={markerLabels} ariaLabel={t('exams.overallChart')} />
            <h4 className="chart-title">{t('exams.skillsChart')}</h4>
            <div className="multiples">
              {SKILLS.map((s) => (
                <div key={s} className="multiple" data-testid={`multiple-${s}`}>
                  <div className="multiple-title">{t(`exams.skills.${s}`)}</div>
                  <ScoreLine compact height={130} passValue={d.passRules.skill} ariaLabel={t(`exams.skills.${s}`)} markerLabels={markerLabels}
                    points={history.map((h) => { const x = h.sections?.find((y) => y.skill === s); return { label: `${shortDate(h.date, lang)} · ${t(`exams.typeShort.${h.type}`)}`, short: shortDate(h.date, lang), value: x?.assessed ? x.score : null, kind: h.type }; })} />
                </div>
              ))}
            </div>
          </>)}
        </>)}
      </section>

      {done > 0 && (
        <section className="card" data-testid="exam-history">
          <h3 className="section-title"><Icon name="clock" /> {t('exams.history')}</h3>
          <div className="table-scroll">
            <table className="viz-table">
              <thead><tr><th>{t('exams.date')}</th><th>{t('exams.type')}</th><th>{t('exams.score')}</th><th>{t('exams.result')}</th><th /></tr></thead>
              <tbody>
                {d.history.map((h) => (
                  <tr key={h.id} data-testid="history-item">
                    <td>{shortDate(h.date, lang)}</td>
                    <td>{t(`exams.typeShort.${h.type}`)} {h.retake && <span className="chip chip-soft">{t('exams.retakeTag')}</span>}</td>
                    <td dir="ltr">{h.overall}%</td>
                    <td><span className={`res ${h.passed ? 'ok' : 'bad'}`}>{h.passed ? `✓ ${t('exams.passed')}` : `✗ ${t('exams.failed')}`}</span></td>
                    <td><Link to={`/exams/${h.id}`} className="link">{t('exams.open')}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, testid }) {
  return <div className="card stat" data-testid={testid}><div><div className="stat-label">{label}</div><div className="stat-value" dir="ltr">{value}</div></div></div>;
}
