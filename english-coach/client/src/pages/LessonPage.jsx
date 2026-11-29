import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, speak, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';

export default function LessonPage() {
  const { t, pick, fmt } = useI18n();
  const [lesson, setLesson] = useState(null);
  const [error, setError] = useState('');
  const [known, setKnown] = useState(new Set());
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [started] = useState(() => Date.now());

  useEffect(() => {
    api('GET', `/api/lesson/today?today=${today()}`).then((d) => setLesson(d.lesson)).catch((e) => setError(e.code));
  }, []);

  if (error) {
    return (
      <div className="page narrow"><div className="card cta-card">
        <p>{t(`errors.${error}`)}</p>
        {error === 'placement_required' && <Link className="btn btn-primary" to="/placement">{t('dash.startPlacement')}</Link>}
      </div></div>
    );
  }
  if (!lesson) return <div className="center-block"><div className="spinner" /></div>;

  const toggle = (en) => setKnown((s) => { const n = new Set(s); n.has(en) ? n.delete(en) : n.add(en); return n; });

  const complete = async () => {
    setBusy(true);
    try {
      const minutes = Math.max(1, Math.round((Date.now() - started) / 60000));
      const res = await api('POST', '/api/lesson/complete', { today: today(), minutes, learnedWords: [...known] });
      setDone(res);
    } catch (e) { setError(e.code); } finally { setBusy(false); }
  };

  const finished = done || lesson.completedToday;

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <span className="chip">{lesson.stage.cefr} · {pick(lesson.stage.title)}</span>
          <h1 className="page-title">{t('lesson.title')} {lesson.isReview && `· ${t('lesson.review')}`}</h1>
          <p className="muted">{t('dash.lessonOf', { n: lesson.lessonNo, t: lesson.totalLessons })}</p>
        </div>
      </div>

      <div className="card">
        <h3 className="section-title">{t('lesson.plan')}</h3>
        <ul className="plan-list">
          {lesson.plan.map((p) => (
            <li key={p.key}><span>{pick(p.title)}</span><span className="chip chip-soft">{fmt(p.minutes)} {t('dash.min')}</span></li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h3 className="section-title">{t('lesson.newWords')} <small className="muted">· {t('lesson.tapToHear')}</small></h3>
        <div className="word-grid">
          {lesson.words.map((w) => (
            <div key={w.en} className={`word-card ${known.has(w.en) ? 'known' : ''}`} data-testid="word-card">
              <button type="button" className="word-play" onClick={() => speak(w.en, 0.8)} aria-label={`play ${w.en}`}>
                <Icon name="speaker" size={18} />
              </button>
              <div className="word-en" dir="ltr">{w.en}</div>
              <div className="word-ar" dir="rtl">{w.ar}</div>
              {!finished && (
                <button type="button" className={`btn btn-sm ${known.has(w.en) ? 'btn-success' : 'btn-outline'}`} onClick={() => toggle(w.en)} data-testid="word-know">
                  {known.has(w.en) ? t('lesson.learned') : t('lesson.iKnow')}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <p className="hint">{t('lesson.phase1Note')}</p>

      {finished ? (
        <div className="alert alert-success" data-testid="lesson-done">
          <strong>{done ? t('lesson.completed') : t('errors.already_completed_today')}</strong>
          {done && <div>{t('lesson.streakNow', { n: done.streak })} · {t('lesson.wordsNow', { n: done.wordsLearned })}</div>}
          <div className="mt"><Link to="/dashboard" className="btn btn-primary">{t('lesson.back')}</Link></div>
        </div>
      ) : (
        <button className="btn btn-primary btn-lg btn-block" onClick={complete} disabled={busy} data-testid="complete-lesson">
          <Icon name="check" /> {t('lesson.complete')}
        </button>
      )}
    </div>
  );
}
