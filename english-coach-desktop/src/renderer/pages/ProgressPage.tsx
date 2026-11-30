import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SKILLS, type ProgressDto } from '../../shared/exams';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon, { type IconName } from '../components/Icon';
import ProgressRing from '../components/ProgressRing';
import { ScoreLine, ChartTable, MinuteBars, SkillBars } from '../components/Charts';
import { shortDate } from './ExamsPage';

/** Level & progress: stage, study time, streaks, totals, last 30 days, skill levels and exam score history — all measured. */
export default function ProgressPage() {
  const { t, fmt, lang } = useApp();
  const [p, setP] = useState<ProgressDto | null>(null);
  const [goal, setGoal] = useState(60);
  const [error, setError] = useState('');
  const [asTable, setAsTable] = useState(false);
  useEffect(() => {
    call(bridge().exams.progress()).then(setP).catch((e: ApiError) => setError(e.code));
    call(bridge().auth.current()).then((s) => { if (s) setGoal(s.profile.dailyMinutes); }).catch(() => {});
  }, []);
  if (!p) {
    if (error === 'placement_required') return <div className="page"><div className="alert alert-warn row-between"><span>{t('errors.placement_required')}</span><Link to="/placement" className="btn btn-primary">{t('dash.startPlacement')}</Link></div></div>;
    return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div> : <div className="boot"><div className="spinner" /></div>;
  }
  const T = p.totals;
  const sk = (s: string) => t(`exams.skills.${s}`);
  const date = (d: string) => shortDate(d, lang);
  const markers = { weekly: t('exams.weeklyMarker'), monthly: t('exams.monthlyMarker') };
  const pts = p.history.map((h) => ({ label: `${date(h.date)} · ${t(`exams.typeShort.${h.type}`)}`, short: date(h.date), value: h.overall, kind: h.type }));
  const studied30 = p.days.some((d) => d.minutes > 0);

  return (
    <div className="page viz-root">
      <header className="page-head"><h1>{t('progress.title')}</h1><p className="muted">{t('progress.subtitle')}</p></header>

      <section className="card hero" data-testid="level-card">
        <div className="hero-main">
          <span className="tag tag-next">{t('progress.level')} · {p.stage.level.cefr}</span>
          <h2 data-testid="progress-level">{p.stage.level[lang]}</h2>
          <p className="muted">{t('progress.stage')}: <strong data-testid="progress-stage">{p.stage.title[lang]}</strong> ({p.stage.cefr}){p.stage.next && <> → {p.stage.next.title[lang]} ({p.stage.next.cefr})</>}</p>
          <div className="bar"><span style={{ inlineSize: `${(p.stageProgress.done / p.stageProgress.total) * 100}%` }} /></div>
          <small className="muted">{t('progress.stageLessons', { d: p.stageProgress.done, t: p.stageProgress.total })}</small>
          <p className="hint small">🔒 {t('exams.stageRule', { o: p.passRules.overall, s: p.passRules.skill })}</p>
          {p.placement && <p className="hint small" data-testid="progress-placement">{t('progress.placement', { l: p.placement.cefr, p: p.placement.percent, d: date(p.placement.date) })}</p>}
        </div>
        <ProgressRing value={p.progressPercent} label={t('progress.pathDone')} text={`${fmt(p.progressPercent)}%`} />
      </section>

      <div className="stats totals" data-testid="totals">
        <Tile icon="clock" tone="violet" label={t('progress.studyTime')} value={t('progress.hours', { h: Math.floor(T.studyMinutes / 60), m: T.studyMinutes % 60 })} sub={`${t('progress.studyDays')}: ${fmt(T.studyDays)}`} testid="t-time" />
        <Tile icon="flame" tone="orange" label={t('progress.streak')} value={fmt(T.streak)} sub={t('progress.bestStreak', { n: T.bestStreak })} testid="t-streak" />
        <Tile icon="book" tone="cyan" label={t('progress.lessons')} value={fmt(T.lessons)} testid="t-lessons" />
        <Tile icon="words" tone="green" label={t('progress.words')} value={fmt(T.words)} sub={t('progress.mastered', { n: T.mastered })} testid="t-words" />
        <Tile icon="film" tone="pink" label={t('progress.videos')} value={`${fmt(T.videos)} / ${fmt(T.videosTotal)}`} testid="t-videos" />
        <Tile icon="mic" tone="violet" label={t('progress.tutor')} value={fmt(T.tutorSessions)} sub={t('progress.tutorMin', { m: T.tutorMinutes })} testid="t-tutor" />
        <Tile icon="test" tone="cyan" label={t('progress.exams')} value={`${fmt(T.passed)} / ${fmt(T.exams)}`} testid="t-exams" />
      </div>

      <section className="card">
        <h2 className="card-title"><Icon name="chart" /> {t('progress.last30')}</h2>
        {studied30
          ? <MinuteBars days={p.days} goal={goal} goalLabel={`${t('dash.planTotal', { m: goal })}`} ariaLabel={t('progress.last30')} unit={t('progress.minutes')} dateLabel={date} />
          : <p className="muted" data-testid="no-study">{t('progress.noStudy')}</p>}
      </section>

      <section className="card" data-testid="skills-now">
        <h2 className="card-title">🎯 {t('progress.skillsNow')}</h2>
        <SkillBars passValue={p.passRules.skill} passLabel={t('exams.passLine', { n: p.passRules.skill })}
          rows={p.skills.map((s) => ({ key: s.skill, label: sk(s.skill), value: s.score, status: s.score == null ? 'not_assessed' : s.score >= 80 ? 'strong' : s.score >= p.passRules.skill ? 'ok' : 'weak', statusLabel: s.score == null ? t('progress.noSkill') : t(`exams.report.${s.score >= 80 ? 'strong' : s.score >= p.passRules.skill ? 'ok' : 'weak'}`) }))} />
      </section>

      <section className="card" data-testid="exam-progress">
        <div className="row-between">
          <h2 className="card-title"><Icon name="test" /> {t('progress.overallChart')}</h2>
          {p.history.length > 0 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsTable((v) => !v)} data-testid="toggle-table">{asTable ? t('exams.chart') : t('exams.table')}</button>}
        </div>
        {p.history.length === 0 ? <div className="row-between"><p className="muted">{t('progress.noExams')}</p><Link to="/exams" className="btn btn-ghost btn-sm">{t('progress.goExams')}</Link></div> : asTable ? (
          <ChartTable testid="progress-table" head={[t('exams.date'), t('exams.type'), ...SKILLS.map(sk), t('exams.score')]}
            rows={p.history.map((h) => [date(h.date), t(`exams.typeShort.${h.type}`), ...SKILLS.map((s) => { const x = h.sections?.find((y) => y.skill === s); return x?.assessed ? `${x.score}%` : '—'; }), `${h.overall}%`])} />
        ) : (<>
          <ScoreLine testid="overall-chart" points={pts} passValue={p.passRules.overall} passLabel={t('exams.passLine', { n: p.passRules.overall })} markerLabels={markers} ariaLabel={t('progress.overallChart')} />
          <h3 className="chart-title">{t('progress.skillsChart')}</h3>
          <div className="multiples">
            {SKILLS.map((s) => (
              <div key={s} className="multiple" data-testid={`multiple-${s}`}>
                <div className="multiple-title">{sk(s)}</div>
                <ScoreLine compact height={130} passValue={p.passRules.skill} ariaLabel={sk(s)}
                  points={p.history.map((h) => { const x = h.sections?.find((y) => y.skill === s); return { label: `${date(h.date)} · ${t(`exams.typeShort.${h.type}`)}`, short: date(h.date), value: x?.assessed ? x.score : null, kind: h.type }; })} />
              </div>
            ))}
          </div>
        </>)}
      </section>
    </div>
  );
}

function Tile({ icon, tone, label, value, sub, testid }: { icon: IconName; tone: string; label: string; value: string; sub?: string; testid: string }) {
  return (
    <div className={`card stat tone-${tone}`} data-testid={testid}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div className="min0"><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{sub && <div className="muted small">{sub}</div>}</div>
    </div>
  );
}
