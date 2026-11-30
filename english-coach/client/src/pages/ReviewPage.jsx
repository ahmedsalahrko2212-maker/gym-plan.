import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import WordQuestion from '../words/WordQuestion.jsx';
import { stopSpeaking, speak } from '../speech.js';
import Icon from '../components/Icon.jsx';

export function useDueLabel() {
  const { t, lang } = useI18n();
  return (date) => {
    const d0 = new Date(`${today()}T00:00:00Z`); const d1 = new Date(`${date}T00:00:00Z`);
    const n = Math.round((d1 - d0) / 86400000);
    if (n <= 0) return t('words.nb.today');
    if (n === 1) return t('words.nb.tomorrow');
    return `${t('words.nb.inDays', { n })} · ${d1.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  };
}

export default function ReviewPage() {
  const { t, fmt } = useI18n();
  const dueLabel = useDueLabel();
  const [queue, setQueue] = useState(null);
  const [pos, setPos] = useState(0);
  const [choice, setChoice] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [stats, setStats] = useState({ answered: 0, correct: 0, words: new Set(), weak: new Map() });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('GET', `/api/words/review?today=${today()}`).then((r) => setQueue(r.items)).catch((e) => setError(e.code));
    return () => stopSpeaking();
  }, []);

  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!queue) return <div className="center-block"><div className="spinner" /></div>;

  if (!queue.length) {
    return (
      <div className="page narrow"><div className="card cta-card" data-testid="review-empty">
        <div className="cta-icon"><Icon name="check" size={30} /></div>
        <h2>{t('words.review.emptyTitle')}</h2><p>{t('words.review.emptyText')}</p>
        <Link to="/words" className="btn btn-primary">{t('words.review.back')}</Link>
      </div></div>
    );
  }

  if (pos >= queue.length) {
    return (
      <div className="page narrow"><div className="card result-card" data-testid="review-done">
        <div className="result-badge">🎉</div>
        <h2>{t('words.review.doneTitle')}</h2>
        <p>{t('words.review.doneText', { n: stats.words.size, c: stats.correct, a: stats.answered })}</p>
        {stats.weak.size > 0 && (<>
          <h3 className="section-title">{t('words.review.weak')}</h3>
          <ul className="result-words">{[...stats.weak.values()].map((w) => <li key={w.id} className="bad"><span>↻</span><strong dir="ltr">{w.en}</strong><span className="muted">{w.ar}</span></li>)}</ul>
        </>)}
        <div className="row-gap"><Link to="/words" className="btn btn-primary">{t('words.review.back')}</Link><Link to="/words/notebook" className="btn btn-ghost">{t('words.notebook')}</Link></div>
      </div></div>
    );
  }

  const q = queue[pos];
  const answer = async (v) => {
    if (feedback || busy) return;
    setChoice(v); setBusy(true);
    try {
      const r = await api('POST', '/api/words/review', { today: today(), qid: q.qid, answer: v });
      setFeedback(r);
      speak(r.word.en, 0.85);
      setStats((s) => {
        const weak = new Map(s.weak);
        if (!r.correct) weak.set(r.word.id, r.word);
        return { answered: s.answered + 1, correct: s.correct + (r.correct ? 1 : 0), words: new Set([...s.words, r.word.id]), weak };
      });
      // A wrong word comes back later in this session with a different question.
      if (r.retry) setQueue((qq) => [...qq, r.retry]);
    } catch (e) { setError(e.code); } finally { setBusy(false); }
  };
  const next = () => { setPos(pos + 1); setChoice(null); setFeedback(null); };

  return (
    <div className="page narrow">
      <Link to="/words" className="back-link">← {t('words.review.back')}</Link>
      <h1 className="page-title">{t('words.review.sessionTitle')}</h1>
      <div className="test-head"><span className="muted" data-testid="review-progress">{t('words.review.progress', { n: fmt(pos + 1), t: fmt(queue.length) })}</span>
        <span className="chip chip-success">✓ {fmt(stats.correct)}</span></div>
      <div className="bar test-bar"><span style={{ width: `${(pos / queue.length) * 100}%` }} /></div>
      <div className="card">
        <WordQuestion key={`${q.qid}-${pos}`} q={q} value={choice} onChange={answer} correct={feedback ? feedback.answer : undefined} disabled={busy} />
        {feedback && (
          <div className={`alert ${feedback.correct ? 'alert-success' : 'alert-error'}`} data-testid="review-feedback">
            <strong>{feedback.correct ? t('words.review.correct') : t('words.review.wrong')}</strong>
            <div className="fb-word"><strong dir="ltr">{feedback.word.en}</strong> — {feedback.word.ar} <span className="ipa" dir="ltr">{feedback.word.ipa}</span></div>
            <div className="small" dir="ltr">{feedback.word.example}</div>
            <div className="small">{t('words.review.nextReview', { d: dueLabel(feedback.word.state.dueDate) })}</div>
          </div>
        )}
      </div>
      {feedback && <button type="button" className="btn btn-primary btn-lg btn-block" onClick={next} data-testid="review-next">{t('words.review.next')}</button>}
    </div>
  );
}
