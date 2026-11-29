import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';

export default function CoursePage() {
  const { t, pick, fmt } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('GET', `/api/daily?today=${today()}`).then(setData).catch((e) => setError(e.code)); }, []);

  if (error) {
    return (
      <div className="page narrow"><div className="card cta-card">
        <p>{t(`errors.${error}`)}</p>
        {error === 'placement_required' && <Link className="btn btn-primary" to="/placement">{t('dash.startPlacement')}</Link>}
      </div></div>
    );
  }
  if (!data) return <div className="center-block"><div className="spinner" /></div>;

  const label = (d) => (d.status === 'completed' ? t('daily.reviewLesson') : d.status === 'in_progress' ? t('daily.continue') : t('daily.start'));

  return (
    <div className="page narrow">
      <h1 className="page-title">{t('daily.courseTitle')}</h1>
      <p className="muted">{t('daily.courseSub')}</p>

      <div className="card plan-card">
        <ul className="plan-chips">
          {data.activities.map((a) => <li key={a.key}><span>{pick(a.title)}</span><strong>{fmt(a.minutes)} {t('dash.min')}</strong></li>)}
        </ul>
      </div>

      <ol className="day-list">
        {data.days.map((d) => {
          const open = ['available', 'in_progress', 'completed'].includes(d.status);
          return (
            <li key={d.day} className={`card day-item st-${d.status}`} data-testid={`day-${d.day}`}>
              <div className="day-num">{d.status === 'completed' ? <Icon name="check" /> : fmt(d.day)}</div>
              <div className="flex1 min0">
                <div className="road-head"><strong>{t('daily.dayN', { n: d.day })}: {pick(d.title)}</strong>
                  <span className={`chip ${d.status === 'completed' ? 'chip-success' : 'chip-soft'}`}>{t(`daily.status.${d.status}`)}</span></div>
                <small className="muted">{pick(d.goal)}</small>
                {d.status === 'in_progress' && <div className="bar mt"><span style={{ width: `${d.percent}%` }} /></div>}
              </div>
              {open ? (
                <Link to={`/lesson/${d.day}`} className={`btn ${d.status === 'completed' ? 'btn-ghost' : 'btn-primary'}`} data-testid={`open-day-${d.day}`}>{label(d)}</Link>
              ) : <span className="lock-ico"><Icon name={d.status === 'tomorrow' ? 'clock' : 'lock'} /></span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
