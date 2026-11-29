import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';

/** Professional English home: choose / change your field, then the communication units for every job. */
export default function CareerPage() {
  const { t, pick, fmt } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const load = () => api('GET', `/api/career?today=${today()}`).then(setData).catch((e) => setError(e.code));
  useEffect(() => { load(); }, []);
  if (error && !data) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!data) return <div className="center-block"><div className="spinner" /></div>;

  const choose = async (id) => {
    setError(''); setSaved('');
    try { await api('PUT', '/api/career/track', { track: id }); setSaved(id); await load(); } catch (e) { setError(e.code); }
  };
  const current = data.tracks.find((x) => x.id === data.current);
  const s = data.summary;

  return (
    <div className="page">
      <h1 className="page-title">{t('career.title')}</h1>
      <p className="muted">{t('career.subtitle')}</p>

      <section className="card career-current" data-testid="career-current">
        <span className="sc-icon">{current.icon}</span>
        <div className="flex1 min0">
          <small className="muted">{t('career.yourField')}</small>
          <h2 data-testid="career-current-title">{pick(current.title)}</h2>
          <div className="muted small">{t('career.words', { s: fmt(current.wordsSaved), t: fmt(current.wordsTotal) })} · {t('career.unitsDone', { n: fmt(s.unitsDone), t: fmt(s.unitsTotal) })}</div>
          <div className="bar mt"><span style={{ width: `${(s.unitsDone / s.unitsTotal) * 100}%` }} /></div>
        </div>
        <div className="career-actions">
          <Link to={`/career/tracks/${current.id}`} className="btn btn-primary" data-testid="open-current-track">{t('career.open')}</Link>
          {s.next && <Link to={`/career/units/${s.next.id}`} className="btn btn-ghost" data-testid="career-next">{t('career.next', { u: pick(s.next.title) })}</Link>}
        </div>
      </section>
      {saved && <div className="alert alert-success" data-testid="field-saved">{t('career.fieldSaved')}</div>}
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      <h2 className="section-title"><Icon name="layers" /> {t('career.chooseField')}</h2>
      <p className="hint">{t('career.fieldHint')}</p>
      <div className="track-grid">
        {data.tracks.map((tr) => (
          <article key={tr.id} className={`card track-card ${tr.id === data.current ? 'on' : ''}`} data-testid={`track-${tr.id}`}>
            <div className="row-between"><span className="sc-icon">{tr.icon}</span>{tr.id === data.current && <span className="chip chip-success">✓ {t('career.current')}</span>}</div>
            <strong>{pick(tr.title)}</strong>
            <small className="muted">{pick(tr.description)}</small>
            <small className="muted">{t('career.words', { s: fmt(tr.wordsSaved), t: fmt(tr.wordsTotal) })}{tr.quiz.completed ? ` · ${t('career.completed')}` : ''}</small>
            <div className="track-btns">
              <Link to={`/career/tracks/${tr.id}`} className="btn btn-ghost btn-sm" data-testid={`open-track-${tr.id}`}>{t('career.open')}</Link>
              {tr.id !== data.current && <button type="button" className="btn btn-primary btn-sm" onClick={() => choose(tr.id)} data-testid={`choose-${tr.id}`}>{t('career.setField')}</button>}
            </div>
          </article>
        ))}
      </div>

      <h2 className="section-title"><Icon name="chat" /> {t('career.skillsTitle')}</h2>
      <p className="hint">{t('career.skillsHint')}</p>
      <div className="unit-grid">
        {data.units.map((u) => (
          <Link key={u.id} to={`/career/units/${u.id}`} className={`card unit-card ${u.quiz.completed ? 'done' : ''}`} data-testid={`unit-${u.id}`}>
            <span className="sc-icon">{u.icon}</span>
            <strong>{pick(u.title)}</strong>
            <small className="muted">{pick(u.goal)}</small>
            <span className="sc-foot">
              <span className={`chip ${u.quiz.completed ? 'chip-success' : 'chip-soft'}`} data-testid="unit-status">
                {u.quiz.completed ? t('career.completed') : u.quiz.bestScore != null ? t('career.best', { s: fmt(u.quiz.bestScore) }) : t('career.notStarted')}
              </span>
              {u.roleplay?.practiced > 0 && <span className="chip chip-soft">🎙️ {t('career.practiced', { n: fmt(u.roleplay.practiced) })}</span>}
              {u.writing && <span className="chip chip-soft">✉️ {t('career.writingN', { n: fmt(u.writing.done), t: fmt(u.writing.total) })}</span>}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
