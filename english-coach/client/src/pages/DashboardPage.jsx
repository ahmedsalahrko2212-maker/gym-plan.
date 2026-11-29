import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ProgressRing from '../components/ProgressRing.jsx';

export default function DashboardPage() {
  const { t, pick, fmt, pct } = useI18n();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('GET', `/api/dashboard?today=${today()}`).then(setData).catch((e) => setErr(e.code));
  }, []);

  if (err) return <div className="alert alert-error">{t(`errors.${err}`)}</div>;
  if (!data) return <div className="center-block"><div className="spinner" /></div>;

  const first = data.user.name.split(' ')[0];

  if (!data.hasPlacement) {
    return (
      <div className="page">
        <h1 className="page-title">{t('dash.hello')} {first} 👋</h1>
        <div className="card cta-card" data-testid="no-placement">
          <div className="cta-icon"><Icon name="test" size={34} /></div>
          <h2>{t('dash.noPlacementTitle')}</h2>
          <p>{t('dash.noPlacementText')}</p>
          <Link to="/placement" className="btn btn-primary btn-lg" data-testid="go-placement">{t('dash.startPlacement')}</Link>
        </div>
      </div>
    );
  }

  const { path } = data;
  const stage = path.stages[path.currentStageIndex];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('dash.hello')} {first} 👋</h1>
          <p className="muted">{t('dash.subtitle')}</p>
        </div>
      </div>

      <section className="hero-card card">
        <div className="hero-main">
          <span className="chip">{t('dash.stage')} · {stage.cefr}</span>
          <h2 data-testid="current-stage">{pick(stage.title)}</h2>
          <p className="muted">{pick(stage.description)}</p>
          <div className="stage-bar">
            <div className="bar"><span style={{ width: `${(path.stageProgress.done / path.stageProgress.total) * 100}%` }} /></div>
            <small>{t('dash.lessonOf', { n: Math.min(path.stageProgress.done + 1, path.stageProgress.total), t: path.stageProgress.total })}</small>
          </div>
          <Link to="/lesson" className="btn btn-primary btn-lg start-btn" data-testid="start-lesson">
            <Icon name="play" size={18} /> {data.studiedToday ? t('dash.doneToday') : t('dash.startLesson')}
          </Link>
        </div>
        <div className="hero-ring">
          <ProgressRing value={path.progressPercent} label={t('dash.progress')} text={pct(path.progressPercent)} />
        </div>
      </section>

      <section className="stats-grid">
        <Stat testid="stat-level" icon="star" tone="violet" label={t('dash.level')} value={pick(path.levelInfo)} sub={path.levelInfo.cefr} />
        <Stat testid="stat-words" icon="book" tone="cyan" label={t('dash.words')} value={fmt(data.wordsLearned)} />
        <Stat testid="stat-streak" icon="flame" tone="orange" label={t('dash.streak')} value={fmt(data.streak)} sub={`${t('dash.totalDays')}: ${fmt(data.totalDays)}`} />
        <Stat testid="stat-progress" icon="chart" tone="green" label={t('dash.progress')} value={pct(path.progressPercent)} />
      </section>

      <section className="card">
        <h3 className="section-title"><Icon name="layers" /> {t('dash.roadmap')}</h3>
        <ol className="roadmap">
          {path.stages.map((s, i) => (
            <li key={s.id} className={`road-item ${s.status}`}>
              <span className="road-dot">{s.status === 'done' || s.status === 'skipped' ? <Icon name="check" size={14} /> : fmt(i + 1)}</span>
              <div className="road-body">
                <div className="road-head"><strong>{pick(s.title)}</strong><span className="chip chip-soft">{s.cefr}</span></div>
                <small className="muted">{t(`dash.status.${s.status}`)} · {pick(s.skills).join(' • ')}</small>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Stat({ icon, tone, label, value, sub, testid }) {
  return (
    <div className={`card stat tone-${tone}`} data-testid={testid}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  );
}
