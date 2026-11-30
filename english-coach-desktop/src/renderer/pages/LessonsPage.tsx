import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CourseOverview } from '../../shared/course';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { ACT_ICON } from '../lessons/parts';

/** The 7-day course: one 60-minute lesson per day, in order. */
export default function LessonsPage() {
  const { t, fmt, lang } = useApp();
  const [data, setData] = useState<CourseOverview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { call(bridge().lessons.overview()).then(setData).catch((e: ApiError) => setError(e.code)); }, []);

  if (error) {
    return (
      <div className="page narrow"><section className="card cta" data-testid="lessons-blocked">
        <p>{t(`errors.${error}`)}</p>
        {error === 'placement_required' && <Link className="btn btn-primary" to="/placement">{t('dash.startPlacement')}</Link>}
      </section></div>
    );
  }
  if (!data) return <div className="boot"><div className="spinner" /></div>;
  const label = (s: string) => (s === 'completed' ? t('daily.reviewLesson') : s === 'in_progress' ? t('daily.continue') : t('daily.start'));

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t('daily.courseTitle')}</h1>
        <p className="muted">{t('daily.courseSub')}</p>
      </header>
      <section className="card">
        <ul className="act-chips">
          {data.activities.map((a) => <li key={a.key}><Icon name={ACT_ICON[a.key]} size={16} /> <span>{a.title[lang]}</span><strong>{fmt(a.minutes)} {t('dash.min')}</strong></li>)}
        </ul>
      </section>
      <ol className="day-list">
        {data.days.map((d) => {
          const open = ['available', 'in_progress', 'completed'].includes(d.status);
          return (
            <li key={d.day} className={`card day-item st-${d.status}`} data-testid={`day-${d.day}`}>
              <div className="day-num">{d.status === 'completed' ? <Icon name="check" /> : fmt(d.day)}</div>
              <div className="flex1 min0">
                <div className="row"><strong>{t('daily.dayN', { n: d.day })}: {d.title[lang]}</strong>
                  <span className={`tag ${d.status === 'completed' ? 'tag-done' : d.status === 'in_progress' || d.status === 'available' ? 'tag-next' : ''}`} data-testid={`day-${d.day}-status`}>{t(`daily.status.${d.status}`)}</span></div>
                <small className="muted">{d.goal[lang]}</small>
                {d.status === 'in_progress' && <div className="bar"><span style={{ inlineSize: `${d.percent}%` }} /></div>}
              </div>
              {open
                ? <Link to={`/lessons/${d.day}`} className={`btn ${d.status === 'completed' ? 'btn-ghost' : 'btn-primary'}`} data-testid={`open-day-${d.day}`}>{label(d.status)}</Link>
                : <span className="lock-ico" title={t(`daily.status.${d.status}`)}><Icon name={d.status === 'tomorrow' ? 'clock' : 'lock'} /></span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
