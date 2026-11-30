import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { TutorStatus } from '../../shared/tutor';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';

/** AI tutor home: today's 20 minutes, the 10 conversation topics, past conversations. */
export default function TutorPage() {
  const { t, s, fmt, lang } = useApp();
  const nav = useNavigate();
  const [st, setSt] = useState<TutorStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { call(bridge().tutor.status()).then(setSt).catch((e: ApiError) => setError(e.code)); }, []);
  if (!st) return error ? <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div> : <div className="boot"><div className="spinner" /></div>;

  const start = async (id: string) => {
    setBusy(id); setError('');
    try { const r = await call(bridge().tutor.start(id)); nav(`/tutor/${r.session.id}`); } catch (e) { setError((e as ApiError).code); setBusy(''); }
  };
  const pct = Math.min(100, (st.minutesToday / st.minutesGoal) * 100);
  const sc = (id: string) => st.scenarios.find((x) => x.id === id);
  const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short' });

  return (
    <div className="page">
      <header className="page-head"><h1>{t('tutor.title')}</h1><p className="muted">{t('tutor.subtitle')}</p></header>
      {!st.ai && (
        <div className="alert alert-warn row-between" data-testid="tutor-not-configured">
          <span><strong>{t('tutor.notConfigured')}</strong><br />{t('tutor.notConfiguredHelp')}</span>
          <Link to="/settings" className="btn btn-primary">{t('tutor.openSettings')}</Link>
        </div>
      )}
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      <section className="card tutor-today" data-testid="tutor-today">
        <span className="ac-icon"><Icon name="mic" size={28} /></span>
        <div className="flex1 min0">
          <div className="row-between"><strong>{t('tutor.today')}</strong><span className="muted" dir="ltr" data-testid="tutor-minutes">{t('tutor.minutes', { m: st.minutesToday, t: st.minutesGoal })}</span></div>
          <div className="bar"><span style={{ inlineSize: `${pct}%` }} /></div>
          {st.minutesToday >= st.minutesGoal && <div className="alert alert-ok">{t('tutor.goalDone')}</div>}
          <p className="hint small">{st.speech === 'azure' ? t('tutor.azureVoice') : t('tutor.localVoice')} · {t('tutor.model', { m: st.model })}</p>
        </div>
      </section>
      <ul className="tips-list">{s.tutor.tips.map((x) => <li key={x}>💡 {x}</li>)}</ul>
      {([['daily', t('tutor.chooseScenario')], ['work', t('tutor.workScenarios')]] as const).map(([group, title]) => (
        <div key={group}>
          <h2 className="card-title">{group === 'work' && <Icon name="briefcase" />} {title}</h2>
          <div className="scenario-grid" data-testid={group === 'daily' ? 'scenarios' : 'scenarios-work'}>
            {st.scenarios.filter((x) => x.group === group).map((x) => (
              <button key={x.id} type="button" className="card scenario-card" disabled={!st.ai || Boolean(busy)} onClick={() => start(x.id)} data-testid={`scenario-${x.id}`}>
                <span className="sc-icon">{x.icon}</span>
                <strong>{x.title[lang]}</strong>
                <small className="muted">{x.goal[lang]}</small>
                <span className="row sc-foot">
                  {x.practiced > 0 && <span className="tag">{t('tutor.practiced', { n: x.practiced })}</span>}
                  <span className="tag tag-next">{busy === x.id ? '…' : t('tutor.start')}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <section className="card">
        <h2 className="card-title"><Icon name="clock" /> {t('tutor.history')}</h2>
        {st.history.length === 0 ? <p className="muted">{t('tutor.noHistory')}</p> : (
          <ul className="history-list" data-testid="tutor-history">
            {st.history.map((h) => (
              <li key={h.id}>
                <Link to={`/tutor/${h.id}`} className="history-row" data-testid="history-row">
                  <span className="sc-icon sm">{sc(h.scenario)?.icon}</span>
                  <span className="flex1 min0"><strong>{sc(h.scenario)?.title[lang]}</strong>
                    <small className="muted"> · {date(h.studyDate)} · {fmt(Math.round(h.durationMs / 60000))} {t('dash.min')}{h.sentences != null && ` · ${t('tutor.r.sentences')}: ${fmt(h.sentences)}`}</small></span>
                  {h.level && <span className="tag tag-next">{h.level}</span>}
                  <span className={`tag ${h.status === 'ended' ? 'tag-done' : ''}`}>{t(`tutor.${h.status}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
