import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { LearningPath, PlacementBank, PlacementResult } from '../../shared/api';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { useAuth } from '../lib/auth';
import { bestVoice, loadVoices, speak } from '../lib/audio';
import Icon from '../components/Icon';

const DONT_KNOW = -1;
type Phase = 'intro' | 'test' | 'submitting' | 'result';

/** Placement test: 30 questions in 5 sections, auto-saved after every answer, keyboard friendly. */
export default function PlacementPage() {
  const { t, fmt, lang, settings } = useApp();
  const { refresh } = useAuth();
  const nav = useNavigate();
  const pick = (o: { ar: string; en: string }) => o[lang];
  const [bank, setBank] = useState<PlacementBank | null>(null);
  const [previous, setPrevious] = useState<PlacementResult | null>(null);
  const [hasDraft, setHasDraft] = useState<{ idx: number; answers: Record<string, number> } | null>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [outcome, setOutcome] = useState<{ result: PlacementResult; path: LearningPath } | null>(null);
  const [error, setError] = useState('');
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null | undefined>(undefined);

  useEffect(() => {
    Promise.all([call(bridge().placement.bank()), call(bridge().placement.result()), call(bridge().placement.draft())])
      .then(([b, r, d]) => { setBank(b); setPrevious(r.result); setHasDraft(d); })
      .catch((e: ApiError) => setError(e.code));
    loadVoices().then((v) => setVoice(bestVoice(v)));
  }, []);

  const sectionTitle = useMemo(() => Object.fromEntries((bank?.sections ?? []).map((s) => [s.id, s.title])), [bank]);
  const qs = bank?.questions ?? [];
  const q = qs[idx];

  // auto-save after every change (answer or position)
  const persist = useCallback((a: Record<string, number>, i: number) => {
    call(bridge().placement.saveDraft({ answers: a, idx: i })).catch((e: ApiError) => setError(e.code));
  }, []);

  const begin = (resume: boolean) => {
    if (resume && hasDraft) { setAnswers(hasDraft.answers); setIdx(Math.min(hasDraft.idx, qs.length - 1)); } else { setAnswers({}); setIdx(0); persist({}, 0); }
    setPhase('test');
  };
  const choose = (v: number) => { const a = { ...answers, [q.id]: v }; setAnswers(a); persist(a, idx); };
  const go = (i: number) => { setIdx(i); persist(answers, i); };
  const answered = Object.keys(answers).length;
  const chosen = q ? answers[q.id] : undefined;
  const last = idx === qs.length - 1;

  const submit = async () => {
    setPhase('submitting');
    const payload = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v === DONT_KNOW ? null : v]));
    try {
      setOutcome(await call(bridge().placement.submit(payload)));
      setPhase('result');
      refresh();
    } catch (e) { setError((e as ApiError).code); setPhase('test'); }
  };

  // keyboard: 1-4 choose, 0 "don't know", Enter next/finish, arrows navigate
  useEffect(() => {
    if (phase !== 'test' || !q) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const n = Number(e.key);
      if (e.key >= '1' && e.key <= '9' && n <= q.options.length) choose(n - 1);
      else if (e.key === '0') choose(DONT_KNOW);
      else if (e.key === 'Enter' && chosen !== undefined) { if (!last) go(idx + 1); else if (answered === qs.length) submit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // listening questions play automatically
  useEffect(() => {
    if (phase !== 'test' || q?.type !== 'listen' || !voice) return undefined;
    const id = setTimeout(() => speak(q.audio!, settings.speechRate, voice), 350);
    return () => clearTimeout(id);
  }, [phase, q, voice, settings.speechRate]);

  if (error && !bank) return <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!bank) return <div className="boot"><div className="spinner" /></div>;

  if (phase === 'intro') {
    return (
      <div className="page narrow">
        <header className="page-head"><h1>{t('placement.title')}</h1></header>
        <section className="card">
          <p className="lead">{t('placement.intro')}</p>
          <h3>{t('placement.sectionsTitle')}</h3>
          <ol className="section-list">
            {bank.sections.map((s) => <li key={s.id}><span>{pick(s.title)}</span><small className="muted">{t('placement.questionsN', { n: qs.filter((x) => x.section === s.id).length })}</small></li>)}
          </ol>
          <div className="row">
            {hasDraft ? (<>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => begin(true)} data-testid="resume-test">{t('placement.resume', { n: hasDraft.idx + 1 })}</button>
              <button type="button" className="btn btn-ghost" onClick={() => begin(false)} data-testid="restart-test">{t('placement.restart')}</button>
            </>) : <button type="button" className="btn btn-primary btn-lg" onClick={() => begin(false)} data-testid="start-test">{t('placement.start')}</button>}
          </div>
        </section>
        {previous && (
          <section className="card" data-testid="previous-result">
            <h3>{t('placement.lastResult')}</h3>
            <p><strong>{pick(previous.levelInfo)}</strong> ({previous.levelInfo.cefr}) — {t('placement.score')}: {fmt(previous.score)}/{fmt(previous.maxScore)}</p>
          </section>
        )}
      </div>
    );
  }

  if (phase === 'submitting') return <div className="boot"><div><div className="spinner" /><p>{t('placement.submitting')}</p></div></div>;

  if (phase === 'result' && outcome) {
    const { result, path } = outcome;
    const stage = path.stages[path.currentStageIndex];
    return (
      <div className="page narrow">
        <section className="card result" data-testid="result">
          <div className="result-badge">{result.levelInfo.cefr}</div>
          <p className="muted">{t('placement.yourLevel')}</p>
          <h1 data-testid="result-level">{pick(result.levelInfo)}</h1>
          <p>{t('placement.score')}: <strong>{fmt(result.score)}</strong> / {fmt(result.maxScore)}</p>
          <h3>{t('placement.bySection')}</h3>
          <div className="section-scores">
            {bank.sections.map((s) => {
              const sc = result.sections[s.id];
              const pct = sc.total ? Math.round((sc.correct / sc.total) * 100) : 0;
              return (
                <div key={s.id} className="section-score" data-testid={`score-${s.id}`}>
                  <div className="row-between"><span>{pick(s.title)}</span><span dir="ltr">{fmt(sc.correct)}/{fmt(sc.total)}</span></div>
                  <div className="bar"><span style={{ inlineSize: `${pct}%` }} /></div>
                </div>
              );
            })}
          </div>
          <div className="alert alert-ok"><strong>{t('placement.pathReady')}</strong><br />{t('placement.startStage')} <strong>{pick(stage.title)}</strong> ({stage.cefr})</div>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => nav('/')} data-testid="go-home">{t('placement.goHome')}</button>
        </section>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <div className="row-between">
        <span className="tag tag-next">{pick(sectionTitle[q.section])}</span>
        <span className="muted" data-testid="q-counter">{t('placement.questionOf', { n: idx + 1, t: qs.length })}</span>
      </div>
      <div className="bar test-bar"><span style={{ inlineSize: `${(answered / qs.length) * 100}%` }} /></div>
      <section className="card question" data-testid="question" data-qid={q.id}>
        <h2 className="q-prompt">{pick(q.prompt)}</h2>
        {q.type === 'listen' && (voice
          ? <div className="row listen-box">
              <button type="button" className="btn btn-primary" onClick={() => speak(q.audio!, settings.speechRate, voice)} data-testid="play-audio"><Icon name="speaker" size={20} /> {t('placement.play')}</button>
              <button type="button" className="btn btn-ghost" onClick={() => speak(q.audio!, 0.6, voice)}>🐢 {t('placement.playSlow')}</button>
            </div>
          : voice === null && <div className="alert alert-warn" data-testid="no-voice">{t('placement.noAudio')}</div>)}
        {q.text && <div className="q-text" dir="ltr">{q.text}</div>}
        <div className="options">
          {q.options.map((o, i) => (
            <button key={o} type="button" className={`option ${chosen === i ? 'selected' : ''}`} onClick={() => choose(i)} dir="auto" aria-pressed={chosen === i} data-testid="option">
              <span className="opt-key">{fmt(i + 1)}</span><span>{o}</span>
            </button>
          ))}
          <button type="button" className={`option option-dk ${chosen === DONT_KNOW ? 'selected' : ''}`} onClick={() => choose(DONT_KNOW)} aria-pressed={chosen === DONT_KNOW} data-testid="dont-know">
            <span className="opt-key">0</span><span>{t('placement.dontKnow')}</span>
          </button>
        </div>
      </section>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      <div className="row-between">
        <div className="row">
          <button type="button" className="btn btn-ghost" disabled={idx === 0} onClick={() => go(idx - 1)} data-testid="back">{t('placement.back')}</button>
          <Link to="/" className="btn btn-ghost" data-testid="exit-test">{t('placement.cancel')}</Link>
        </div>
        {last
          ? <button type="button" className="btn btn-primary" disabled={chosen === undefined || answered < qs.length} onClick={submit} data-testid="finish">{t('placement.finish')}</button>
          : <button type="button" className="btn btn-primary" disabled={chosen === undefined} onClick={() => go(idx + 1)} data-testid="next">{t('placement.next')}</button>}
      </div>
      <p className="hint center">{chosen === undefined ? t('placement.answerRequired') : t('placement.keys')}</p>
    </div>
  );
}
