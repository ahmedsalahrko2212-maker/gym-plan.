import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { HomeData, PlacementDraft } from '../../shared/api';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon, { type IconName } from '../components/Icon';
import ProgressRing from '../components/ProgressRing';

const PLAN_ICON: Record<string, IconName> = { listening: 'speaker', vocabulary: 'words', video: 'film', conversation: 'mic', review: 'refresh', quiz: 'test' };

/** Home: greeting, level, stage, stats, today's plan and the learning path — all from the local database. */
export default function HomePage() {
  const { t, fmt, lang } = useApp();
  const [data, setData] = useState<HomeData | null>(null);
  const [draft, setDraft] = useState<PlacementDraft | null>(null);
  const [error, setError] = useState('');
  const pick = (o: { ar: string; en: string }) => o[lang];

  useEffect(() => {
    call(bridge().home.get()).then(setData).catch((e: ApiError) => setError(e.code));
    call(bridge().placement.draft()).then(setDraft).catch(() => {});
  }, []);
  if (error) return <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!data) return <div className="boot"><div className="spinner" /></div>;

  const first = data.user.name.split(' ')[0];
  if (!data.path) {
    return (
      <div className="page">
        <header className="page-head"><h1>{t('dash.hello', { name: first })}</h1></header>
        <section className="card cta" data-testid="no-placement">
          <span className="cta-icon"><Icon name="test" size={34} /></span>
          <h2>{t('dash.noPlacementTitle')}</h2>
          <p className="muted">{t('dash.noPlacementText')}</p>
          <Link to="/placement" className="btn btn-primary btn-lg" data-testid="go-placement">
            {draft ? t('dash.continuePlacement', { n: draft.idx + 1, t: draft.total ?? 0 }) : t('dash.startPlacement')}
          </Link>
        </section>
      </div>
    );
  }

  const { path, plan, stats } = data;
  const stage = path.stages[path.currentStageIndex];
  return (
    <div className="page">
      <header className="page-head">
        <h1>{t('dash.hello', { name: first })}</h1>
        <p className="muted">{t('dash.subtitle')}</p>
      </header>

      <div className="dash-grid">
        <section className="card hero" data-testid="hero">
          <div className="hero-main">
            <span className="tag tag-next">{t('dash.stage')} · {stage.cefr}</span>
            <h2 data-testid="current-stage">{pick(stage.title)}</h2>
            <p className="muted">{pick(stage.description)}</p>
            <div className="bar"><span style={{ inlineSize: `${(path.stageProgress.done / path.stageProgress.total) * 100}%` }} /></div>
            <small className="muted">{t('dash.lessonOf', { n: Math.min(path.stageProgress.done + 1, path.stageProgress.total), t: path.stageProgress.total })}</small>
            <TodayBox daily={data.daily} />
          </div>
          <ProgressRing value={path.progressPercent} label={t('dash.progress')} text={`${fmt(path.progressPercent)}%`} />
        </section>

        <section className="stats" data-testid="stats">
          <Stat icon="star" tone="violet" label={t('dash.level')} value={pick(path.levelInfo)} sub={path.levelInfo.cefr} testid="stat-level" />
          <Stat icon="words" tone="cyan" label={t('dash.words')} value={fmt(stats.wordsLearned)} testid="stat-words" />
          <Stat icon="flame" tone="orange" label={t('dash.streak')} value={fmt(stats.streak)} sub={`${t('dash.totalDays')}: ${fmt(stats.totalDays)}`} testid="stat-streak" />
        </section>
      </div>

      {data.coach && <CoachPanel c={data.coach} />}

      {data.words && <WordsStrip w={data.words} v={data.videos} tutor={data.tutor} exams={data.exams} career={data.career} />}

      {plan && (
        <section className="card" data-testid="plan">
          <div className="row-between">
            <h2 className="card-title">{t('dash.todayPlan')}</h2>
            <span className="muted small">{t('dash.planTotal', { m: plan.totalMinutes })} · <Link to="/settings" className="link">{t('dash.planEdit')}</Link></span>
          </div>
          <ol className="plan">
            {plan.items.map((it) => {
              const inner = (<>
                <span className="plan-icon"><Icon name={PLAN_ICON[it.key]} size={18} /></span>
                <strong>{t(`dash.planItems.${it.key}`)}</strong>
                <span className="plan-min" dir="ltr">{fmt(it.minutes)} {t('dash.min')}</span>
                {!it.available && <span className="phase-tag"><Icon name="lock" size={12} /> {t('dash.soon', { n: it.phase })}</span>}
              </>);
              const lessonOpen = it.available && data.daily?.currentDay && ['available', 'in_progress'].includes(data.daily.status ?? '');
              return (
                <li key={it.key} data-testid={`plan-${it.key}`}>
                  {lessonOpen ? <Link to={`/lessons/${data.daily!.currentDay}`} className="plan-item link-item">{inner}</Link> : <div className={`plan-item ${it.available ? '' : 'locked'}`}>{inner}</div>}
                </li>
              );
            })}
          </ol>
          <p className="hint">{t('dash.planNote2')}</p>
        </section>
      )}

      <section className="card" data-testid="roadmap">
        <div className="row-between">
          <h2 className="card-title">{t('dash.roadmap')}</h2>
          <Link to="/placement" className="btn btn-ghost btn-sm" data-testid="retake">{t('dash.retake')}</Link>
        </div>
        <ol className="roadmap path">
          {path.stages.map((s, i) => (
            <li key={s.id} className={`road ${s.status === 'current' ? 'next' : s.status === 'done' || s.status === 'skipped' ? 'done' : 'later'}`} data-testid={`stage-${s.status}`}>
              <span className="road-dot">{s.status === 'done' || s.status === 'skipped' ? <Icon name="check" size={14} /> : fmt(i + 1)}</span>
              <div>
                <strong>{pick(s.title)}</strong> <span className="tag">{s.cefr}</span>
                <div className="muted small">{t(`dash.status.${s.status}`)} · {s.skills[lang].join(' • ')}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Stat({ icon, tone, label, value, sub, testid }: { icon: IconName; tone: string; label: string; value: string; sub?: string; testid: string }) {
  return (
    <div className={`card stat tone-${tone}`} data-testid={testid}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{sub && <div className="muted small">{sub}</div>}</div>
    </div>
  );
}

function TodayBox({ daily }: { daily: HomeData['daily'] }) {
  const { t, lang, fmt } = useApp();
  if (!daily) return null;
  if (daily.finished) {
    return (<div className="today-box" data-testid="today-box"><strong>{t('daily.msg.courseFinished')}</strong>
      <Link to="/lessons" className="btn btn-ghost" data-testid="start-lesson">{t('daily.msg.backToCourse')}</Link></div>);
  }
  const st = daily.status;
  const label = st === 'in_progress' ? `${t('daily.continue')} · ${fmt(daily.percent)}%` : st === 'tomorrow' ? t('dash.doneToday') : t('dash.startLesson');
  return (
    <div className="today-box" data-testid="today-box">
      <div className="row"><span className="tag tag-next">{t('daily.dayOf', { n: daily.currentDay ?? 0, t: daily.courseDays })}</span><strong>{daily.title?.[lang]}</strong></div>
      <div className="bar"><span style={{ inlineSize: `${st === 'tomorrow' ? 100 : daily.percent}%` }} /></div>
      <small className="muted" data-testid="today-percent">{t('daily.dailyProgress')}: {fmt(st === 'tomorrow' ? 100 : daily.percent)}%</small>
      {st === 'tomorrow'
        ? <p className="muted small">{t('daily.msg.tomorrow')}</p>
        : <Link to={`/lessons/${daily.currentDay}`} className="btn btn-primary btn-lg" data-testid="start-lesson"><Icon name="play" size={18} /> {label}</Link>}
    </div>
  );
}

function WordsStrip({ w, v, tutor, exams, career }: { w: NonNullable<HomeData['words']>; v: HomeData['videos']; tutor: HomeData['tutor']; exams: HomeData['exams']; career: HomeData['career'] }) {
  const { t, fmt } = useApp();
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
          <div className="flex1 min0"><strong>{t('tutor.title')}</strong><div className="muted small" data-testid="dash-tutor">{t('tutor.today')}: {t('tutor.minutes', { m: fmt(tutor.minutesToday), t: fmt(tutor.minutesGoal) })}</div></div>
          <Link to="/tutor" className={`btn ${tutor.minutesToday < tutor.minutesGoal ? 'btn-primary' : 'btn-ghost'}`} data-testid="dash-tutor-open">{t('tutor.start')}</Link>
        </div>
      )}
      {exams && <ExamsItem e={exams} />}
      {career && <CareerItem c={career} />}
      {v && (
        <div className="ws-item">
          <span className="stat-icon tone-bg-orange"><Icon name="film" /></span>
          <div className="flex1 min0"><strong>{t('videos.title')}</strong><div className="muted small" data-testid="dash-videos">{t('videos.dashText', { c: fmt(v.completed), t: fmt(v.total) })}</div></div>
          <Link to="/videos" className="btn btn-ghost" data-testid="dash-open-videos">{t('videos.open')}</Link>
        </div>
      )}
    </section>
  );
}

/** Home: when the next exams open, or that one is waiting (with a direct button). */
function ExamsItem({ e }: { e: NonNullable<HomeData['exams']> }) {
  const { t, fmt } = useApp();
  const open = e.weekly.status === 'in_progress' || e.monthly.status === 'in_progress';
  const ready = ['available', 'retake_available'].includes(e.weekly.status) || ['available', 'retake_available'].includes(e.monthly.status);
  const line = (type: 'weekly' | 'monthly') => {
    const s = e[type];
    if (s.status === 'available' || s.status === 'retake_available') return t(`exams.dash.${type}Now`);
    if (s.status === 'locked') return t(`exams.dash.${type}In`, { n: fmt(s.daysLeft ?? 0) });
    return null;
  };
  const parts = [open ? t('exams.dash.inProgress') : null, line('weekly'), line('monthly'), e.pendingReviews ? t('exams.dash.reviews', { n: e.pendingReviews }) : null].filter(Boolean);
  return (
    <div className="ws-item">
      <span className="stat-icon tone-bg-cyan"><Icon name="test" /></span>
      <div className="flex1 min0"><strong>{t('exams.dash.title')}</strong><div className="muted small" data-testid="dash-exams">{parts.join(' · ')}</div></div>
      <Link to="/exams" className={`btn ${open || ready || e.pendingReviews ? 'btn-primary' : 'btn-ghost'}`} data-testid="dash-open-exams">{t('exams.dash.open')}</Link>
    </div>
  );
}

/** The smart coach: three measured skills, the content level, and today's personalised plan (each task opens its page). */
function CoachPanel({ c }: { c: NonNullable<HomeData['coach']> }) {
  const { t, fmt, lang } = useApp();
  const reason = (it: (typeof c.plan)[number]) => t(`coach.reasons.${it.reason}`, { n: it.count ?? 0, u: it.unit ? it.unit.title[lang] : '' });
  return (
    <section className="card coach-panel" data-testid="coach">
      <div className="row-between">
        <div><h2 className="card-title flush"><Icon name="star" /> {t('coach.title')}</h2><p className="muted small">{t('coach.subtitle')}</p></div>
        <span className="tag tag-next" data-testid="coach-level">{t('coach.level')}: {t(`coach.levels.${c.difficulty.level}`)}</span>
      </div>
      {c.difficulty.changedNow && <div className="alert alert-ok" data-testid="coach-change">{t(`coach.${c.difficulty.changedNow}`)}</div>}
      <div className="coach-skills">
        {(['listening', 'conversation', 'memory'] as const).map((k) => {
          const s = c.skills[k];
          return (
            <div key={k} className={`coach-skill st-${s.status}`} data-testid={`coach-${k}`}>
              <div className="row-between"><strong>{t(`coach.skills.${k}`)}</strong><span className="small" dir="ltr">{s.score == null ? '—' : `${fmt(s.score)}%`}</span></div>
              <div className="bar"><span style={{ inlineSize: `${s.score ?? 0}%` }} /></div>
              <small className="cs-status">{t(`coach.status.${s.status}`)}</small>
            </div>
          );
        })}
      </div>
      {c.wordsCap && <p className="hint small" data-testid="coach-cap">🧠 {t('coach.wordsCap', { n: c.wordsCap })}</p>}
      <div className="row-between mt"><h3 className="small">{t('coach.planTitle')}</h3>{c.plan.length > 0 && <small className="muted">{t('coach.total', { m: c.totalMinutes })}</small>}</div>
      {c.plan.length === 0 ? <p className="muted" data-testid="coach-empty">{t('coach.empty')}</p> : (
        <ol className="coach-plan" data-testid="coach-plan">
          {c.plan.map((it) => (
            <li key={it.id} className={`cp-item ${it.reason.endsWith('_weak') ? 'focus' : ''}`} data-testid={`coach-item-${it.kind}`}>
              <div className="flex1 min0"><strong>{t(`coach.kinds.${it.kind}`)}{it.video ? ` · ${it.video.title[lang]}` : ''}</strong><div className="muted small">{reason(it)}</div></div>
              <span className="tag" dir="ltr">{fmt(it.minutes)} {t('coach.min')}</span>
              <Link to={it.link} className="btn btn-primary btn-sm" data-testid={`coach-go-${it.kind}`}>{t('coach.go')}</Link>
            </li>
          ))}
        </ol>
      )}
      <p className="hint small">{t('coach.levelRule', { s: 85 })}</p>
    </section>
  );
}

function CareerItem({ c }: { c: NonNullable<HomeData['career']> }) {
  const { t, fmt, lang } = useApp();
  return (
    <div className="ws-item">
      <span className="stat-icon tone-bg-orange"><Icon name="briefcase" /></span>
      <div className="flex1 min0"><strong>{t('career.title')} · {c.track.icon} {c.track.title[lang]}</strong>
        <div className="muted small" data-testid="dash-career-text">{t('career.unitsDone', { n: fmt(c.unitsDone), t: fmt(c.unitsTotal) })}{c.next ? ` · ${t('career.next', { u: c.next.title[lang] })}` : ''}</div></div>
      <Link to={c.next ? `/career/units/${c.next.id}` : '/career'} className="btn btn-ghost" data-testid="dash-career">{t('career.open')}</Link>
    </div>
  );
}
