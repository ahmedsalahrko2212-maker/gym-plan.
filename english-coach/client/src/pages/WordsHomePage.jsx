import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';

export default function WordsHomePage() {
  const { t, pick, fmt } = useI18n();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');

  const load = () => api('GET', `/api/words/summary?today=${today()}`).then(setS).catch((e) => setError(e.code));
  useEffect(() => { load(); }, []);

  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!s) return <div className="center-block"><div className="spinner" /></div>;

  const changePerDay = async (e) => {
    await api('PUT', '/api/words/settings', { wordsPerDay: Number(e.target.value) });
    load();
  };
  const ts = s.todaySet;

  return (
    <div className="page">
      <h1 className="page-title">{t('words.title')}</h1>
      <p className="muted">{t('words.subtitle')}</p>

      <section className="stats-grid five">
        <Tile testid="ws-learned" tone="cyan" icon="book" label={t('words.stats.learned')} value={fmt(s.learned)} sub={t('words.stats.ofTotal', { t: s.bankTotal })} to="/words/notebook" />
        <Tile testid="ws-due" tone="violet" icon="refresh" label={t('words.stats.due')} value={fmt(s.dueToday)} to="/words/notebook?status=due" />
        <Tile testid="ws-forgotten" tone="orange" icon="flame" label={t('words.stats.forgotten')} value={fmt(s.forgotten)} to="/words/notebook?status=forgotten" />
        <Tile testid="ws-mastered" tone="green" icon="check" label={t('words.stats.mastered')} value={fmt(s.mastered)} to="/words/notebook?status=mastered" />
        <Tile testid="ws-favorites" tone="pink" icon="star" label={t('words.stats.favorites')} value={fmt(s.favorites)} to="/words/notebook?status=favorites" />
      </section>

      <div className="two-col">
        <section className="card action-card" data-testid="today-set">
          <div className="ac-icon"><Icon name="words" size={26} /></div>
          <h2>{t('words.today.title')}</h2>
          <p className="muted">
            {ts.status === 'new' && t('words.today.newText', { n: ts.count })}
            {ts.status === 'learning' && t('words.today.learningText', { n: ts.count })}
            {ts.status === 'done' && t('words.today.doneText')}
            {ts.status === 'bank_finished' && t('words.today.finishedText')}
          </p>
          {ts.status === 'new' && <Link to="/words/learn" className="btn btn-primary btn-lg" data-testid="start-set">{t('words.today.start')}</Link>}
          {ts.status === 'learning' && <Link to="/words/learn" className="btn btn-primary btn-lg" data-testid="start-set">{t('words.today.continue')}</Link>}
          {ts.status === 'done' && <Link to="/words/learn" className="btn btn-ghost btn-lg" data-testid="start-set">{t('words.today.results')}</Link>}
          <label className="per-day">
            {t('words.today.perDay')}
            <select value={s.wordsPerDay} onChange={changePerDay} data-testid="per-day">
              {[5, 6, 7, 8].map((n) => <option key={n} value={n}>{fmt(n)}</option>)}
            </select>
          </label>
          {s.wordsToday < s.wordsPerDay && <p className="hint small" data-testid="coach-cap">🧠 {t('coach.wordsCap', { n: fmt(s.wordsToday) })}</p>}
        </section>

        <section className="card action-card" data-testid="review-card">
          <div className="ac-icon alt"><Icon name="refresh" size={26} /></div>
          <h2>{t('words.review.title')}</h2>
          <p className="muted">{s.dueToday ? t('words.review.text', { n: s.dueToday }) : t('words.review.none')}</p>
          <Link to="/words/review" className={`btn btn-lg ${s.dueToday ? 'btn-primary' : 'btn-ghost'}`} data-testid="start-review">{t('words.review.start')}</Link>
          <p className="hint small">{t('words.srsInfo')}</p>
        </section>
      </div>

      <section className="card">
        <div className="row-between">
          <h3 className="section-title"><Icon name="layers" /> {t('words.topics')}</h3>
          <Link to="/words/notebook" className="btn btn-ghost btn-sm" data-testid="open-notebook"><Icon name="search" size={16} /> {t('words.openNotebook')}</Link>
        </div>
        <ul className="topic-list">
          {s.topics.map((tp) => (
            <li key={tp.id}>
              <Link to={`/words/notebook?topic=${tp.id}`} className="topic-row" data-testid={`topic-${tp.id}`}>
                <span className="topic-icon">{tp.icon}</span>
                <span className="flex1 min0">
                  <span className="row-between"><strong>{pick(tp.title)}</strong><small className="muted" dir="ltr">{fmt(tp.learned)} / {fmt(tp.total)}</small></span>
                  <span className="bar"><span style={{ width: `${(tp.learned / tp.total) * 100}%` }} /></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Tile({ icon, tone, label, value, sub, to, testid }) {
  return (
    <Link to={to} className={`card stat tone-${tone}`} data-testid={testid}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </Link>
  );
}
