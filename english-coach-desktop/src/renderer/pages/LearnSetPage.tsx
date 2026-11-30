import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Question, SetDto, SetResult } from '../../shared/words';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { say, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';
import { WordCard, WordQuestion } from '../words/WordParts';

/** Today's word set: study each card, then a quiz (2 questions per word). Position and answers are auto-saved. */
export default function LearnSetPage() {
  const { t, lang } = useApp();
  const [set, setSet] = useState<SetDto | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    call(bridge().words.todaySet()).then(async (r) => {
      setSet(r.set);
      setDraft(r.set.status === 'learning' ? await call(bridge().words.getDraft(`set:${r.set.id}`)) : null);
    }).catch((e: ApiError) => setError(e.code));
    return () => stopSpeaking();
  }, []);
  if (error) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/words" className="btn btn-ghost">{t('words.learn.back')}</Link></div>;
  if (!set || draft === undefined) return <div className="boot"><div className="spinner" /></div>;
  return (
    <div className="page narrow">
      <Link to="/words" className="back-link">← {t('words.learn.back')}</Link>
      <div className="row-between">
        <h1>{t('words.today.title')}</h1>
        <span className="tag tag-next">{t('words.today.setNo', { n: set.setNo })} · {set.topic.icon} {set.topic.title[lang]}</span>
      </div>
      {set.status === 'completed' && set.result
        ? <SetResultView result={set.result} />
        : <SetFlow key={set.id} set={set} draft={draft} onFinished={(result) => setSet({ ...set, status: 'completed', result })} />}
    </div>
  );
}

function SetFlow({ set, draft, onFinished }: { set: SetDto; draft: Record<string, unknown> | null; onFinished(r: SetResult): void }) {
  const { t, fmt, settings } = useApp();
  const [phase, setPhase] = useState<'cards' | 'quiz'>((draft?.phase as 'cards' | 'quiz') ?? 'cards');
  const [idx, setIdx] = useState<number>((draft?.idx as number) ?? 0);
  const [viewed, setViewed] = useState<number[]>((draft?.viewed as number[]) ?? [0]);
  const [answers, setAnswers] = useState<(number | null)[]>((draft?.answers as (number | null)[]) ?? []);
  const [qi, setQi] = useState<number>((draft?.qi as number) ?? 0);
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const words = set.words;
  const first = useRef(true);

  // auto-save the flow (debounced) to the local database
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const id = setTimeout(() => { call(bridge().words.saveDraft(`set:${set.id}`, { phase, idx, viewed, answers, qi })).catch(() => {}); }, 250);
    return () => clearTimeout(id);
  }, [phase, idx, viewed, answers, qi, set.id]);
  useEffect(() => { if (phase === 'quiz' && !questions) call(bridge().words.quiz(set.id)).then(setQuestions).catch((e: ApiError) => setError(e.code)); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback((n: number) => { if (n < 0 || n >= words.length) return; setIdx(n); setViewed((v) => (v.includes(n) ? v : [...v, n])); stopSpeaking(); }, [words.length]);
  // keyboard: arrows move between cards (direction follows the reading direction), Space listens
  useEffect(() => {
    if (phase !== 'cards') return undefined;
    const rtl = document.documentElement.dir === 'rtl';
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowLeft') go(idx + (rtl ? 1 : -1));
      else if (e.key === 'ArrowRight') go(idx + (rtl ? -1 : 1));
      else if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); say(words[idx].en, settings.speechRate); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, idx, go, words, settings.speechRate]);

  const allViewed = words.every((_, i) => viewed.includes(i));
  if (phase === 'cards') {
    return (<>
      {draft && <div className="alert alert-ok small" data-testid="set-resumed">{t('words.today.resumed')}</div>}
      <div className="dots">{words.map((x, i) => <button key={x.id} type="button" className={`dot ${i === idx ? 'cur' : ''} ${viewed.includes(i) ? 'seen' : ''}`} onClick={() => go(i)} aria-label={x.en} />)}</div>
      <p className="muted center" data-testid="card-of">{t('words.learn.cardOf', { n: idx + 1, t: words.length })}</p>
      <section className="card"><WordCard word={words[idx]} /></section>
      <div className="row-between">
        <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => go(idx - 1)}>{t('words.learn.prev')}</button>
        {idx < words.length - 1
          ? <button type="button" className="btn btn-primary" onClick={() => go(idx + 1)} data-testid="card-next">{t('words.learn.next')}</button>
          : <button type="button" className="btn btn-primary" disabled={!allViewed} onClick={() => { stopSpeaking(); setPhase('quiz'); }} data-testid="start-quiz">{t('words.learn.startQuiz')}</button>}
      </div>
      <p className="hint center">{idx === words.length - 1 && !allViewed ? t('words.learn.viewAll') : `⌨️ ${t('words.today.keys')}`}</p>
    </>);
  }
  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!questions) return <div className="boot"><div className="spinner" /></div>;
  const q = questions[Math.min(qi, questions.length - 1)];
  const cur = answers[qi];
  const last = qi === questions.length - 1;
  const submit = async () => {
    setBusy(true);
    try { onFinished((await call(bridge().words.submitQuiz(set.id, answers as number[]))).result); } catch (e) { setError((e as ApiError).code); } finally { setBusy(false); }
  };
  return (<>
    <h2><Icon name="test" /> {t('words.learn.quizTitle')}</h2>
    <span className="muted" data-testid="quiz-counter">{t('words.learn.questionOf', { n: fmt(qi + 1), t: fmt(questions.length) })}</span>
    <div className="bar test-bar"><span style={{ inlineSize: `${(answers.filter((a) => a != null).length / questions.length) * 100}%` }} /></div>
    <section className="card"><WordQuestion key={q.qid} q={q} value={cur ?? undefined} onChange={(v) => setAnswers((a) => { const n = [...a]; n[qi] = v; return n; })} /></section>
    <div className="row-between">
      <button type="button" className="btn btn-ghost" disabled={qi === 0} onClick={() => setQi(qi - 1)}>{t('words.learn.prev')}</button>
      {last
        ? <button type="button" className="btn btn-primary" disabled={cur == null || busy} onClick={submit} data-testid="quiz-submit">{t('words.learn.submit')}</button>
        : <button type="button" className="btn btn-primary" disabled={cur == null} onClick={() => setQi(qi + 1)} data-testid="quiz-next">{t('words.learn.next')}</button>}
    </div>
  </>);
}

function SetResultView({ result }: { result: SetResult }) {
  const { t } = useApp();
  const missed = result.perWord.filter((p) => !p.correct);
  return (
    <section className="card result" data-testid="set-result">
      <div className="result-badge">{Math.round((result.score / result.total) * 100)}%</div>
      <h2>{t('words.learn.resultTitle')}</h2>
      <p data-testid="set-score">{t('words.learn.score', { s: result.score, t: result.total })}</p>
      <ul className="result-words">
        {result.perWord.map((p) => <li key={p.id} className={p.correct ? 'ok' : 'bad'} data-testid="result-word"><span>{p.correct ? '✓' : '✗'}</span><strong dir="ltr">{p.en}</strong><span className="muted">{p.ar}</span></li>)}
      </ul>
      <div className="alert alert-ok">{t('words.learn.added')}</div>
      {missed.length > 0 && <p className="hint">{t('words.learn.missedNote')}</p>}
      <div className="row center-row">
        {missed.length > 0 && <Link to="/words/review" className="btn btn-primary" data-testid="go-review">{t('words.learn.goReview')}</Link>}
        <Link to="/words/notebook" className="btn btn-ghost" data-testid="go-notebook">{t('words.learn.goNotebook')}</Link>
        <Link to="/words" className="btn btn-ghost">{t('words.learn.back')}</Link>
      </div>
    </section>
  );
}
