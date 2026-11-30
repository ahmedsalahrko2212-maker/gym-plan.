import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CareerOverview } from '../../shared/career';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';

/** Professional English home: your field (change any time), the four field tracks, and communication units for every job. */
export default function CareerPage() {
  const { t, fmt, lang } = useApp();
  const [data, setData] = useState<CareerOverview | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const load = () => call(bridge().career.overview()).then(setData).catch((e: ApiError) => setError(e.code));
  useEffect(() => { load(); }, []);
  if (!data) return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div> : <div className="boot"><div className="spinner" /></div>;

  const choose = async (id: string) => {
    setError(''); setSaved(false);
    try { await call(bridge().career.setTrack(id)); setSaved(true); await load(); } catch (e) { setError((e as ApiError).code); }
  };
  const current = data.tracks.find((x) => x.id === data.current)!;
  const s = data.summary;
  return (
    <div className="page">
      <header className="page-head"><h1>{t('career.title')}</h1><p className="muted">{t('career.subtitle')}</p></header>
      <section className="card career-current" data-testid="career-current">
        <span className="sc-icon">{current.icon}</span>
        <div className="flex1 min0">
          <small className="muted">{t('career.yourField')}</small>
          <h2 data-testid="career-current-title">{current.title[lang]}</h2>
          <div className="muted small">{t('career.words', { s: fmt(current.wordsSaved), t: fmt(current.wordsTotal) })} · {t('career.unitsDone', { n: fmt(s.unitsDone), t: fmt(s.unitsTotal) })}</div>
          <div className="bar"><span style={{ inlineSize: `${(s.unitsDone / s.unitsTotal) * 100}%` }} /></div>
        </div>
        <div className="row">
          <Link to={`/career/tracks/${current.id}`} className="btn btn-primary" data-testid="open-current-track">{t('career.open')}</Link>
          {s.next && <Link to={`/career/units/${s.next.id}`} className="btn btn-ghost" data-testid="career-next">{t('career.next', { u: s.next.title[lang] })}</Link>}
        </div>
      </section>
      {saved && <div className="alert alert-ok" data-testid="field-saved">{t('career.fieldSaved')}</div>}
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      <h2 className="card-title mt"><Icon name="briefcase" /> {t('career.chooseField')}</h2>
      <p className="hint">{t('career.fieldHint')}</p>
      <div className="track-grid">
        {data.tracks.map((tr) => (
          <article key={tr.id} className={`card track-card ${tr.id === data.current ? 'on' : ''}`} data-testid={`track-${tr.id}`}>
            <div className="row-between"><span className="sc-icon">{tr.icon}</span>{tr.id === data.current && <span className="tag tag-done">✓ {t('career.current')}</span>}</div>
            <strong>{tr.title[lang]}</strong>
            <small className="muted">{tr.description[lang]}</small>
            <small className="muted">{t('career.words', { s: fmt(tr.wordsSaved), t: fmt(tr.wordsTotal) })}{tr.quiz.completed ? ` · ${t('career.completed')}` : ''}</small>
            <div className="row">
              <Link to={`/career/tracks/${tr.id}`} className="btn btn-ghost btn-sm" data-testid={`open-track-${tr.id}`}>{t('career.open')}</Link>
              {tr.id !== data.current && <button type="button" className="btn btn-primary btn-sm" onClick={() => choose(tr.id)} data-testid={`choose-${tr.id}`}>{t('career.setField')}</button>}
            </div>
          </article>
        ))}
      </div>

      <h2 className="card-title mt"><Icon name="mic" /> {t('career.skillsTitle')}</h2>
      <p className="hint">{t('career.skillsHint')}</p>
      <div className="unit-grid">
        {data.units.map((u) => (
          <Link key={u.id} to={`/career/units/${u.id}`} className={`card unit-card link-item ${u.quiz.completed ? 'done' : ''}`} data-testid={`unit-${u.id}`}>
            <span className="sc-icon">{u.icon}</span>
            <strong>{u.title[lang]}</strong>
            <small className="muted">{u.goal[lang]}</small>
            <span className="row sc-foot">
              <span className={`tag ${u.quiz.completed ? 'tag-done' : ''}`} data-testid="unit-status">{u.quiz.completed ? t('career.completed') : u.quiz.bestScore != null ? t('career.best', { s: fmt(u.quiz.bestScore) }) : t('career.notStarted')}</span>
              {(u.roleplay?.practiced ?? 0) > 0 && <span className="tag">🎙️ {t('career.practiced', { n: fmt(u.roleplay!.practiced) })}</span>}
              {u.writing && <span className="tag">✉️ {t('career.writingN', { n: fmt(u.writing.done), t: fmt(u.writing.total) })}</span>}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
