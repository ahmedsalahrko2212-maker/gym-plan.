import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';

export default function TutorPage() {
  const { t, pick, fmt, lang } = useI18n();
  const nav = useNavigate();
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => { api('GET', `/api/tutor/status?today=${today()}`).then(setSt).catch((e) => setError(e.code)); }, []);
  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!st) return <div className="center-block"><div className="spinner" /></div>;

  const start = async (id) => {
    setBusy(id); setError('');
    try {
      const r = await api('POST', '/api/tutor/sessions', { scenario: id, today: today() });
      nav(`/tutor/${r.session.id}`);
    } catch (e) { setError(e.code); setBusy(''); }
  };
  const pct = Math.min(100, (st.minutesToday / st.minutesGoal) * 100);
  const sc = (id) => st.scenarios.find((s) => s.id === id);

  return (
    <div className="page">
      <h1 className="page-title">{t('tutor.title')}</h1>
      <p className="muted">{t('tutor.subtitle')}</p>

      {!st.ai && (
        <div className="alert alert-warn" data-testid="tutor-not-configured">
          <strong>{t('tutor.notConfigured')}</strong><br />{t('tutor.notConfiguredHelp')}
        </div>
      )}

      <section className="card tutor-today" data-testid="tutor-today">
        <div className="tt-icon"><Icon name="mic" size={30} /></div>
        <div className="flex1 min0">
          <div className="row-between"><strong>{t('tutor.today')}</strong><span className="muted" dir="ltr" data-testid="tutor-minutes">{t('tutor.minutes', { m: fmt(st.minutesToday), t: fmt(st.minutesGoal) })}</span></div>
          <div className="bar mt"><span style={{ width: `${pct}%` }} /></div>
          {st.minutesToday >= st.minutesGoal && <div className="alert alert-success mt">{t('tutor.goalDone')}</div>}
          <p className="hint small mt">{st.speech === 'azure' ? t('tutor.azureVoice') : t('tutor.browserVoice')}</p>
        </div>
      </section>

      <ul className="tips-list">{t('tutor.tips').map((x) => <li key={x}>💡 {x}</li>)}</ul>

      {[['daily', t('tutor.chooseScenario')], ['work', t('tutor.workScenarios')]].map(([group, title]) => (
        <div key={group}>
          <h2 className="section-title">{group === 'work' && <Icon name="briefcase" />} {title}</h2>
          <div className="scenario-grid" data-testid={`scenarios-${group}`}>
            {st.scenarios.filter((s) => s.group === group).map((s) => (
              <button key={s.id} type="button" className="card scenario-card" disabled={!st.ai || Boolean(busy)} onClick={() => start(s.id)} data-testid={`scenario-${s.id}`}>
                <span className="sc-icon">{s.icon}</span>
                <strong>{pick(s.title)}</strong>
                <small className="muted">{pick(s.goal)}</small>
                <span className="sc-foot">
                  {s.practiced > 0 && <span className="chip chip-soft">{t('tutor.practiced', { n: s.practiced })}</span>}
                  <span className="chip">{busy === s.id ? '…' : t('tutor.start')}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}

      <section className="card">
        <h3 className="section-title"><Icon name="clock" /> {t('tutor.history')}</h3>
        {st.history.length === 0 ? <p className="muted">{t('tutor.noHistory')}</p> : (
          <ul className="history-list" data-testid="tutor-history">
            {st.history.map((h) => (
              <li key={h.id}>
                <Link to={`/tutor/${h.id}`} className="history-row" data-testid="history-row">
                  <span className="sc-icon sm">{sc(h.scenario)?.icon}</span>
                  <span className="flex1 min0">
                    <strong>{pick(sc(h.scenario)?.title)}</strong>
                    <small className="muted">
                      {new Date(`${h.studyDate}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short' })} · {fmt(Math.round(h.durationMs / 60000))} {t('dash.min')}
                      {h.sentences != null && ` · ${t('tutor.r.sentences')}: ${fmt(h.sentences)}`}
                    </small>
                  </span>
                  {h.level && <span className="chip">{h.level}</span>}
                  <span className={`chip ${h.status === 'ended' ? 'chip-success' : 'chip-soft'}`}>{t(`tutor.${h.status}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
