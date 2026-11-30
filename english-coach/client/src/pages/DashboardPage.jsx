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
          <TodayBox daily={data.daily} />
        </div>
        <div className="hero-ring">
          <ProgressRing value={path.progressPercent} label={t('dash.progress')} text={pct(path.progressPercent)} />
        </div>
      </section>

      {data.coach && <CoachPanel c={data.coach} />}
      {data.exams && <ExamStrip e={data.exams} />}
      {data.career && <CareerStrip c={data.career} />}
      {data.words && <WordsStrip w={data.words} v={data.videos} tutor={data.tutor} />}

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

function TodayBox({ daily }) {
  const { t, pick, fmt } = useI18n();
  if (!daily) return null;
  if (daily.finished) {
    return (
      <div className="today-box" data-testid="today-box">
        <strong>{t('daily.msg.courseFinished')}</strong>
        <Link to="/lesson" className="btn btn-primary btn-lg start-btn" data-testid="start-lesson">{t('daily.msg.backToCourse')}</Link>
      </div>
    );
  }
  const st = daily.status;
  const label = st === 'in_progress' ? `${t('daily.continue')} · ${fmt(daily.percent)}%` : st === 'tomorrow' ? t('dash.doneToday') : t('dash.startLesson');
  return (
    <div className="today-box" data-testid="today-box">
      <div className="today-head">
        <span className="chip chip-soft">{t('daily.dayOf', { n: daily.currentDay, t: daily.courseDays })}</span>
        <strong>{pick(daily.title)}</strong>
      </div>
      <div className="stage-bar">
        <div className="bar"><span style={{ width: `${st === 'tomorrow' ? 100 : daily.percent}%` }} /></div>
        <small data-testid="today-percent">{t('daily.dailyProgress')}: {fmt(st === 'tomorrow' ? 100 : daily.percent)}%</small>
      </div>
      {st === 'tomorrow' ? (
        <>
          <p className="muted small">{t('daily.msg.tomorrow')}</p>
          <Link to="/lesson" className="btn btn-ghost btn-lg start-btn" data-testid="start-lesson"><Icon name="check" size={18} /> {label}</Link>
        </>
      ) : (
        <Link to={`/lesson/${daily.currentDay}`} className="btn btn-primary btn-lg start-btn" data-testid="start-lesson">
          <Icon name="play" size={18} /> {label}
        </Link>
      )}
    </div>
  );
}

function WordsStrip({ w, v, tutor }) {
  const { t, fmt } = useI18n();
  const ts = w.todaySet;
  return (
    <section className="card words-strip" data-testid="words-strip">
      <div className="ws-item">
        <span className="stat-icon tone-bg-cyan"><Icon name="words" /></span>
        <div className="flex1 min0">
          <strong>{t('words.today.title')}</strong>
          <div className="muted small">
            {ts.status === 'new' && t('words.today.newText', { n: ts.count })}
            {ts.status === 'learning' && t('words.today.learningText', { n: ts.count })}
            {ts.status === 'done' && t('words.today.doneText')}
            {ts.status === 'bank_finished' && t('words.today.finishedText')}
          </div>
        </div>
        {['new', 'learning'].includes(ts.status) && <Link to="/words/learn" className="btn btn-primary" data-testid="dash-learn-words">{t('words.today.start')}</Link>}
      </div>
      <div className="ws-item">
        <span className="stat-icon tone-bg-violet"><Icon name="refresh" /></span>
        <div className="flex1 min0">
          <strong>{t('words.review.title')}</strong>
          <div className="muted small" data-testid="dash-due">{w.dueToday ? t('words.review.text', { n: fmt(w.dueToday) }) : t('words.review.none')}</div>
        </div>
        <Link to="/words/review" className={`btn ${w.dueToday ? 'btn-primary' : 'btn-ghost'}`} data-testid="dash-review">{t('words.review.start')}</Link>
      </div>
      {tutor && (
        <div className="ws-item">
          <span className="stat-icon tone-bg-violet"><Icon name="mic" /></span>
          <div className="flex1 min0">
            <strong>{t('tutor.title')}</strong>
            <div className="muted small" data-testid="dash-tutor" dir="auto">{t('tutor.today')}: {t('tutor.minutes', { m: fmt(tutor.minutesToday), t: fmt(tutor.minutesGoal) })}</div>
          </div>
          <Link to="/tutor" className={`btn ${tutor.minutesToday < tutor.minutesGoal ? 'btn-primary' : 'btn-ghost'}`} data-testid="dash-tutor-open">{t('tutor.start')}</Link>
        </div>
      )}
      {v && (
        <div className="ws-item">
          <span className="stat-icon tone-bg-orange"><Icon name="film" /></span>
          <div className="flex1 min0">
            <strong>{t('videos.title')}</strong>
            <div className="muted small" data-testid="dash-videos">{t('videos.dashText', { c: fmt(v.completed), t: fmt(v.total) })}</div>
          </div>
          <Link to="/videos" className="btn btn-ghost" data-testid="dash-open-videos">{t('videos.open')}</Link>
        </div>
      )}
    </section>
  );
}

function ExamStrip({ e }) {
  const { t, fmt } = useI18n();
  const urgent = e.pendingReviews > 0 || ['available', 'in_progress', 'retake_available'].includes(e.weekly.status) || ['available', 'in_progress', 'retake_available'].includes(e.monthly.status);
  const line = (type) => {
    const s = e[type];
    return `${t(`exams.types.${type}`)}: ${t(`exams.status.${s.status}`, { n: s.status === 'locked' ? fmt(s.daysLeft) : s.pendingReviews, d: s.dueDate })}`;
  };
  return (
    <section className={`card exam-strip ${urgent ? 'urgent' : ''}`} data-testid="exam-strip">
      <span className="stat-icon tone-bg-orange"><Icon name="chart" /></span>
      <div className="flex1 min0">
        <strong>{t('exams.title')}</strong>
        <div className="muted small" data-testid="exam-strip-weekly">{line('weekly')}</div>
        <div className="muted small">{line('monthly')}</div>
        {e.pendingReviews > 0 && <div className="small">🎯 {t('exams.reviewsTitle')}: {fmt(e.pendingReviews)}</div>}
      </div>
      <Link to="/exams" className={`btn ${urgent ? 'btn-primary' : 'btn-ghost'}`} data-testid="dash-exams">{t('exams.nav')}</Link>
    </section>
  );
}

function CoachPanel({ c }) {
  const { t, pick, fmt } = useI18n();
  const reason = (it) => t(`coach.reasons.${it.reason}`, { n: fmt(it.count ?? 0), u: it.unit ? pick(it.unit.title) : '' });
  return (
    <section className="card coach-panel" data-testid="coach">
      <div className="row-between wrap">
        <div>
          <h3 className="section-title"><Icon name="star" /> {t('coach.title')}</h3>
          <p className="muted small">{t('coach.subtitle')}</p>
        </div>
        <span className="chip" data-testid="coach-level">{t('coach.level')}: {t(`coach.levels.${c.difficulty.level}`)}</span>
      </div>
      {c.difficulty.changedNow && <div className="alert alert-success" data-testid="coach-change">{t(`coach.${c.difficulty.changedNow}`)}</div>}
      <div className="coach-skills">
        {['listening', 'conversation', 'memory'].map((k) => {
          const s = c.skills[k];
          return (
            <div key={k} className={`coach-skill st-${s.status}`} data-testid={`coach-${k}`}>
              <div className="row-between"><strong>{t(`coach.skills.${k}`)}</strong><span className="small" dir="ltr">{s.score == null ? '—' : `${fmt(s.score)}%`}</span></div>
              <div className="bar"><span style={{ width: `${s.score ?? 0}%` }} /></div>
              <small className="cs-status">{t(`coach.status.${s.status}`)}</small>
            </div>
          );
        })}
      </div>
      {c.wordsCap && <p className="hint small">🧠 {t('coach.wordsCap', { n: fmt(c.wordsCap) })}</p>}
      <div className="row-between"><h4>{t('coach.planTitle')}</h4>{c.plan.length > 0 && <small className="muted">{t('coach.total', { m: fmt(c.totalMinutes) })}</small>}</div>
      {c.plan.length === 0 ? <p className="muted" data-testid="coach-empty">{t('coach.empty')}</p> : (
        <ol className="coach-plan" data-testid="coach-plan">
          {c.plan.map((it) => (
            <li key={it.id} className={`cp-item ${it.reason?.endsWith('_weak') ? 'focus' : ''}`} data-testid={`plan-${it.kind}`}>
              <div className="flex1 min0">
                <strong>{t(`coach.kinds.${it.kind}`)}{it.video ? ` · ${pick(it.video.title)}` : ''}</strong>
                <div className="muted small">{reason(it)}</div>
              </div>
              <span className="chip chip-soft" dir="ltr">{fmt(it.minutes)} {t('coach.min')}</span>
              <Link to={it.link} className="btn btn-primary btn-sm" data-testid={`plan-go-${it.kind}`}>{t('coach.go')}</Link>
            </li>
          ))}
        </ol>
      )}
      <p className="hint small">{t('coach.levelRule', { s: 85 })}</p>
    </section>
  );
}

function CareerStrip({ c }) {
  const { t, pick, fmt } = useI18n();
  return (
    <section className="card exam-strip" data-testid="career-strip">
      <span className="stat-icon tone-bg-cyan"><Icon name="briefcase" /></span>
      <div className="flex1 min0">
        <strong>{t('career.title')} · {c.track.icon} {pick(c.track.title)}</strong>
        <div className="muted small">{t('career.unitsDone', { n: fmt(c.unitsDone), t: fmt(c.unitsTotal) })} · {t('career.words', { s: fmt(c.trackWordsSaved), t: fmt(c.trackWordsTotal) })}</div>
        {c.next && <div className="small">{t('career.next', { u: pick(c.next.title) })}</div>}
      </div>
      <Link to={c.next ? `/career/units/${c.next.id}` : '/career'} className="btn btn-ghost" data-testid="dash-career">{t('career.open')}</Link>
    </section>
  );
}
