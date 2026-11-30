import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { UnitDetail, Writing as WritingDto } from '../../shared/career';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { CareerQuiz, DialoguePlayer, PhraseList, Tabs } from '../career/CareerBits';

/** One communication unit: key phrases, model dialogue, quiz, AI voice role-play, and (emails) writing with feedback. */
export default function CareerUnitPage() {
  const id = String(useParams().id);
  const { t, fmt, lang } = useApp();
  const nav = useNavigate();
  const [data, setData] = useState<UnitDetail | null>(null);
  const [tab, setTab] = useState('phrases');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setData(null); setTab('phrases'); call(bridge().career.unit(id)).then(setData).catch((e: ApiError) => setError(e.code)); }, [id]);
  if (!data) return error ? <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/career" className="btn btn-ghost">{t('career.back')}</Link></div> : <div className="boot"><div className="spinner" /></div>;

  const u = data.unit;
  const mode = data.speech;
  const startRoleplay = async () => {
    setBusy(true); setError('');
    try { const r = await call(bridge().tutor.start(u.roleplay!.scenario)); nav(`/tutor/${r.session.id}`); } catch (e) { setError((e as ApiError).code); setBusy(false); }
  };
  const tabs = [
    { id: 'phrases', label: t('career.tabs.phrases') }, { id: 'dialogue', label: u.writingTasks ? t('career.modelEmail') : t('career.tabs.dialogue') }, { id: 'quiz', label: t('career.tabs.quiz') },
    ...(u.roleplay ? [{ id: 'roleplay', label: t('career.tabs.roleplay') }] : []),
    ...(u.writingTasks ? [{ id: 'writing', label: t('career.tabs.writing') }] : []),
  ];
  return (
    <div className="page narrow">
      <Link to="/career" className="back-link">← {t('career.back')}</Link>
      <header className="page-head"><h1>{u.icon} {u.title[lang]}</h1><p className="muted">{u.goal[lang]}</p>
        {data.progress.completed && <span className="tag tag-done" data-testid="unit-completed">{t('career.completed')} · {t('career.best', { s: fmt(data.progress.bestScore ?? 0) })}</span>}</header>
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {error && <div className="alert alert-error mt">{t(`errors.${error}`) !== `errors.${error}` ? t(`errors.${error}`) : t(`tutor.s.${error}`)}</div>}
      {tab === 'phrases' && <div className="mt"><PhraseList items={u.phrases} mode={mode} /></div>}
      {tab === 'dialogue' && <section className="card mt"><DialoguePlayer dialogue={u.dialogue} mode={mode} /></section>}
      {tab === 'quiz' && <div className="mt"><CareerQuiz key={id} questions={data.quiz} mode={mode} pass={70} onSubmit={async (answers) => { const r = await call(bridge().career.unitQuiz(id, answers)); setData((d) => d && ({ ...d, progress: r.progress })); return r; }} /></div>}
      {tab === 'roleplay' && u.roleplay && (
        <section className="card roleplay-card mt" data-testid="roleplay">
          <span className="sc-icon"><Icon name="mic" size={26} /></span>
          <h3>{u.roleplay.title[lang]}</h3>
          <p className="muted">{u.roleplay.goal[lang]}</p>
          <p>{t('career.roleplayIntro')}</p>
          {!data.ai && <div className="alert alert-warn row-between" data-testid="roleplay-no-ai"><span>{t('career.aiMissing')}</span><Link to="/settings" className="btn btn-ghost btn-sm">{t('career.openSettings')}</Link></div>}
          <button type="button" className="btn btn-primary btn-lg" disabled={!data.ai || busy} onClick={startRoleplay} data-testid="start-roleplay"><Icon name="mic" size={18} /> {t('career.startRoleplay')}</button>
        </section>
      )}
      {tab === 'writing' && u.writingTasks && <Writing tasks={u.writingTasks} ai={data.ai} initial={data.writings} />}
    </div>
  );
}

function Writing({ tasks, ai, initial }: { tasks: NonNullable<UnitDetail['unit']['writingTasks']>; ai: boolean; initial: WritingDto[] }) {
  const { t, fmt, lang } = useApp();
  const [taskId, setTaskId] = useState(tasks[0].id);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WritingDto | null>(null);
  const [aiError, setAiError] = useState('');
  const [history, setHistory] = useState(initial);
  const [done, setDone] = useState(() => new Set(tasks.filter((x) => x.done).map((x) => x.id)));
  const task = tasks.find((x) => x.id === taskId)!;
  const send = async () => {
    setBusy(true); setError(''); setAiError('');
    try {
      const r = await call(bridge().career.write(taskId, text));
      setResult(r.writing); setAiError(r.aiError || '');
      setHistory((h) => [r.writing, ...h]);
      if (r.passed) setDone((d) => new Set([...d, taskId]));
    } catch (e) { setError((e as ApiError).code); } finally { setBusy(false); }
  };
  return (
    <section className="writing mt" data-testid="writing">
      <p className="muted">{t('career.writingIntro')} {ai ? t('career.writingAi') : t('career.writingNoAi')}</p>
      <div className="task-pick">
        {tasks.map((x) => (
          <button key={x.id} type="button" className={`card task-btn ${x.id === taskId ? 'on' : ''}`} onClick={() => { setTaskId(x.id); setResult(null); }} aria-pressed={x.id === taskId} data-testid={`task-${x.id}`}>
            <span>{x.prompt[lang]}</span>{done.has(x.id) && <span className="tag tag-done">{t('career.taskDone')}</span>}
          </button>
        ))}
      </div>
      <div className="card">
        <label className="field">
          <span><strong>{t('career.task')}:</strong> {task.prompt[lang]}</span>
          <small className="muted">{t('career.mustInclude', { k: '' })}<bdi dir="ltr">{task.keywords.join(', ')}</bdi></small>
          <textarea dir="ltr" rows={9} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('career.placeholder')} data-testid="email-text" />
        </label>
        <div className="row-between mt">
          <small className="muted">{t('career.chars', { n: fmt(text.length) })}</small>
          <button type="button" className="btn btn-primary" disabled={busy || text.trim().length < 10} onClick={send} data-testid="email-send">{busy ? t('career.sending') : t('career.send')}</button>
        </div>
        {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      </div>
      {result && <WritingResult w={result} aiError={aiError} />}
      {history.length > 0 && (
        <details className="card" data-testid="previous-emails">
          <summary><strong>{t('career.previous')}</strong> ({fmt(history.length)})</summary>
          <ul className="history-list mt">{history.map((w) => <li key={w.id} className="prev-email"><span className="tag">{fmt(w.score)}/100</span> <small className="muted" dir="ltr">{w.date}</small><pre dir="ltr">{w.text}</pre></li>)}</ul>
        </details>
      )}
    </section>
  );
}

function WritingResult({ w, aiError }: { w: WritingDto; aiError: string }) {
  const { t, fmt } = useApp();
  return (
    <div className="card writing-result" data-testid="writing-result">
      <h3 data-testid="writing-score">{t('career.score', { s: fmt(w.score) })}</h3>
      <ul className="checks">
        {w.checks.map((c) => (
          <li key={c.id} className={c.ok ? 'ok' : 'no'} data-testid={`check-${c.id}`}>
            <span aria-hidden="true">{c.ok ? '✓' : '✗'}</span> {t(`career.checks.${c.id}`)}
            {c.id === 'keywords' && !c.ok && <small className="muted"> — {t('career.missing', { k: c.missing!.join(', ') })}</small>}
            {c.id === 'length' && <small className="muted"> — {t('career.wordsCount', { n: fmt(c.words ?? 0) })}</small>}
          </li>
        ))}
      </ul>
      {aiError && <div className="alert alert-warn" data-testid="ai-failed">{t('career.aiFailed')}</div>}
      {w.ai && (
        <div className="ai-feedback" data-testid="ai-feedback">
          <h4>🤖 {t('career.aiTitle')}</h4>
          <p>{w.ai.feedbackAr}</p>
          <div className="wf-label">{t('career.corrected')}</div>
          <pre dir="ltr" className="corrected">{w.ai.corrected}</pre>
          {w.ai.mistakes.length > 0 && (<><div className="wf-label">{t('career.mistakes')}</div>
            <ul className="mistakes">{w.ai.mistakes.map((m) => <li key={m.wrong}><div dir="ltr"><s>{m.wrong}</s> → <strong>{m.right}</strong></div><div className="muted small">{m.explanationAr}</div></li>)}</ul></>)}
          {w.ai.usefulPhrase && <p className="hint">💡 {t('career.useful')}: <strong dir="ltr">{w.ai.usefulPhrase.en}</strong> — {w.ai.usefulPhrase.ar}</p>}
        </div>
      )}
    </div>
  );
}
