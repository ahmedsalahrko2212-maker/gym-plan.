import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Question, ReviewAnswer, WordDto } from '../../shared/words';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { say, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';
import { WordQuestion, useDueLabel } from '../words/WordParts';

/** Spaced-repetition review: due words weakest first; a wrong word comes back later in the session. Enter = next. */
export default function WordReviewPage() {
  const { t, fmt, settings } = useApp();
  const dueLabel = useDueLabel();
  const [queue, setQueue] = useState<Question[] | null>(null);
  const [pos, setPos] = useState(0);
  const [choice, setChoice] = useState<number | undefined>(undefined);
  const [feedback, setFeedback] = useState<ReviewAnswer | null>(null);
  const [stats, setStats] = useState({ answered: 0, correct: 0, words: new Set<string>(), weak: new Map<string, WordDto>() });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { call(bridge().words.review()).then((r) => setQueue(r.items)).catch((e: ApiError) => setError(e.code)); return () => stopSpeaking(); }, []);
  const next = () => { setPos((p) => p + 1); setChoice(undefined); setFeedback(null); };
  useEffect(() => {
    if (!feedback) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback]);

  if (error) return <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!queue) return <div className="boot"><div className="spinner" /></div>;
  if (!queue.length) {
    return (
      <div className="page narrow"><section className="card cta" data-testid="review-empty">
        <span className="cta-icon"><Icon name="check" size={30} /></span>
        <h2>{t('words.review.emptyTitle')}</h2><p>{t('words.review.emptyText')}</p>
        <Link to="/words" className="btn btn-primary">{t('words.review.back')}</Link>
      </section></div>
    );
  }
  if (pos >= queue.length) {
    return (
      <div className="page narrow"><section className="card result" data-testid="review-done">
        <div className="result-badge">🎉</div>
        <h2>{t('words.review.doneTitle')}</h2>
        <p>{t('words.review.doneText', { n: stats.words.size, c: stats.correct, a: stats.answered })}</p>
        {stats.weak.size > 0 && (<>
          <h3>{t('words.review.weak')}</h3>
          <ul className="result-words">{[...stats.weak.values()].map((w) => <li key={w.id} className="bad"><span>↻</span><strong dir="ltr">{w.en}</strong><span className="muted">{w.ar}</span></li>)}</ul>
        </>)}
        <div className="row center-row"><Link to="/words" className="btn btn-primary">{t('words.review.back')}</Link><Link to="/words/notebook" className="btn btn-ghost">{t('words.notebook')}</Link></div>
      </section></div>
    );
  }
  const q = queue[pos];
  const answer = async (v: number) => {
    if (feedback || busy) return;
    setChoice(v); setBusy(true);
    try {
      const r = await call(bridge().words.answer(q.qid, v));
      setFeedback(r);
      say(r.word.en, settings.speechRate);
      setStats((s) => {
        const weak = new Map(s.weak);
        if (!r.correct) weak.set(r.word.id, r.word);
        return { answered: s.answered + 1, correct: s.correct + (r.correct ? 1 : 0), words: new Set([...s.words, r.word.id]), weak };
      });
      if (r.retry) setQueue((qq) => [...qq!, r.retry!]);
    } catch (e) { setError((e as ApiError).code); } finally { setBusy(false); }
  };
  return (
    <div className="page narrow">
      <Link to="/words" className="back-link">← {t('words.review.back')}</Link>
      <h1>{t('words.review.sessionTitle')}</h1>
      <div className="row-between"><span className="muted" data-testid="review-progress">{t('words.review.progress', { n: fmt(pos + 1), t: fmt(queue.length) })}</span><span className="tag tag-done">✓ {fmt(stats.correct)}</span></div>
      <div className="bar test-bar"><span style={{ inlineSize: `${(pos / queue.length) * 100}%` }} /></div>
      <section className="card">
        <WordQuestion key={`${q.qid}-${pos}`} q={q} value={choice} onChange={answer} correct={feedback ? feedback.answer : undefined} disabled={busy} />
        {feedback && (
          <div className={`alert ${feedback.correct ? 'alert-ok' : 'alert-error'}`} data-testid="review-feedback">
            <strong>{feedback.correct ? t('words.review.correct') : t('words.review.wrong')}</strong>
            <div><strong dir="ltr">{feedback.word.en}</strong> — {feedback.word.ar} <span className="ipa" dir="ltr">{feedback.word.ipa}</span></div>
            <div className="small" dir="ltr">{feedback.word.example}</div>
            <div className="small">{t('words.review.nextReview', { d: dueLabel(feedback.word.state.dueDate) })}</div>
          </div>
        )}
      </section>
      {feedback && <button type="button" className="btn btn-primary btn-lg btn-block" onClick={next} data-testid="review-next">{t('words.review.next')} ⏎</button>}
    </div>
  );
}
