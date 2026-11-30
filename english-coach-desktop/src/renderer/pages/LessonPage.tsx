import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ActivityKey, ActivityState, CourseOverview, Drafts, LessonState, PublicDay } from '../../shared/course';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { useAuth } from '../lib/auth';
import { mmss, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';
import { DraftProvider } from '../lessons/draft';
import { ACT_ICON, TimerCard } from '../lessons/parts';
import {
  ConversationActivity, ListeningActivity, QuizActivity, ReviewActivity, VideoActivity, VocabularyActivity, type ActivityProps,
} from '../lessons/Activities';

const COMPONENTS: Record<ActivityKey, ComponentType<ActivityProps>> = {
  listening: ListeningActivity, vocabulary: VocabularyActivity, video: VideoActivity,
  conversation: ConversationActivity, review: ReviewActivity, quiz: QuizActivity,
};
const HEARTBEAT_MS = 5_000;

/** One daily lesson: six timed activities in order, saved continuously in the local database. */
export default function LessonPage() {
  const day = Number(useParams().day);
  const { t, fmt, lang } = useApp();
  const { session } = useAuth();
  const [content, setContent] = useState<PublicDay | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [state, setState] = useState<LessonState | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [selected, setSelected] = useState<ActivityKey | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<{ state: LessonState; overview: CourseOverview } | null>(null);
  const [resumed, setResumed] = useState(false);
  const [, setTick] = useState(0);
  const syncing = useRef(false);
  const stateRef = useRef<LessonState | null>(null);

  const apply = useCallback((s: LessonState) => { setState(s); stateRef.current = s; setFetchedAt(Date.now()); }, []);

  useEffect(() => {
    call(bridge().lessons.open(day)).then((d) => {
      setContent(d.content); setDrafts(d.drafts);
      setSelected(d.state.currentKey ?? d.state.activities[d.state.activities.length - 1].key);
      if (d.state.status === 'in_progress' && d.state.activities.some((a) => a.started)) setResumed(true);
      apply(d.state);
    }).catch((e: ApiError) => setError(e.code));
  }, [day, apply]);

  const running = state?.activities.find((a) => a.running);
  const elapsedOf = (a: ActivityState) => (a.running ? Math.min(a.requiredMs, a.elapsedMs + (Date.now() - fetchedAt)) : a.elapsedMs);

  // live clock + heartbeat keeping the saved timer alive while this window is open
  useEffect(() => {
    if (!running) return undefined;
    const tick = setInterval(() => setTick((n) => n + 1), 500);
    const beat = setInterval(() => { call(bridge().lessons.heartbeat(day)).then(apply).catch(() => {}); }, HEARTBEAT_MS);
    return () => { clearInterval(tick); clearInterval(beat); };
  }, [running?.key, day, apply]); // eslint-disable-line react-hooks/exhaustive-deps

  if (running && elapsedOf(running) >= running.requiredMs && !syncing.current) {
    syncing.current = true;
    call(bridge().lessons.heartbeat(day)).then(apply).catch(() => {}).finally(() => { syncing.current = false; });
  }

  // leaving the lesson page pauses the timer (closing the program pauses it in the main process)
  useEffect(() => () => {
    const r = stateRef.current?.activities.find((a) => a.running);
    if (r) call(bridge().lessons.pause(day, r.key)).catch(() => {});
    stopSpeaking();
  }, [day]);

  const act = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true); setActionError('');
    try { return await fn(); } catch (e) { setActionError(t(`errors.${(e as ApiError).code}`)); return null; } finally { setBusy(false); }
  };
  const start = (key: ActivityKey) => act(async () => apply(await call(bridge().lessons.start(day, key))));
  const pause = (key: ActivityKey) => act(async () => { stopSpeaking(); apply(await call(bridge().lessons.pause(day, key))); });

  // keyboard: Space starts / pauses the current activity timer (not while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;
      const s = stateRef.current;
      const cur = s?.activities.find((a) => a.key === selected);
      if (!s || !cur || s.status === 'completed' || cur.done || elapsedOf(cur) >= cur.requiredMs) return;
      e.preventDefault();
      if (cur.running) pause(cur.key); else start(cur.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error) {
    const msg = error === 'come_back_tomorrow' ? t('daily.msg.tomorrow') : error === 'day_locked' ? t('daily.msg.locked') : t(`errors.${error}`);
    return (
      <div className="page narrow"><section className="card cta" data-testid="day-blocked">
        <span className="cta-icon"><Icon name={error === 'come_back_tomorrow' ? 'clock' : 'lock'} size={30} /></span>
        <p>{msg}</p>
        {error === 'placement_required' ? <Link className="btn btn-primary" to="/placement">{t('dash.startPlacement')}</Link> : <Link className="btn btn-primary" to="/lessons">{t('daily.msg.backToCourse')}</Link>}
      </section></div>
    );
  }
  if (!content || !state) return <div className="boot"><div className="spinner" /></div>;

  if (finished) {
    return (
      <div className="page narrow">
        <section className="card result" data-testid="lesson-complete">
          <div className="result-badge">🎉</div>
          <h1>{t('daily.msg.completedTitle')}</h1>
          <p className="muted">{t('daily.msg.completedText')}</p>
          {finished.overview.finished && <div className="alert alert-ok">{t('daily.msg.courseFinished')}</div>}
          <div className="summary-grid">
            {finished.state.activities.filter((a) => (a.result as { total?: number } | null)?.total).map((a) => {
              const r = a.result as { score: number; total: number };
              return <div key={a.key} className="summary-item"><span>{a.title[lang]}</span><strong dir="ltr">{fmt(r.score)}/{fmt(r.total)}</strong></div>;
            })}
          </div>
          <div className="row center-row">
            <Link to="/" className="btn btn-primary btn-lg" data-testid="go-home">{t('daily.msg.backHome')}</Link>
            <Link to="/lessons" className="btn btn-ghost btn-lg">{t('daily.msg.backToCourse')}</Link>
          </div>
        </section>
      </div>
    );
  }

  const dayDone = state.status === 'completed';
  const submit = (key: ActivityKey) => async (result: unknown) => {
    const r = await act(async () => call(bridge().lessons.task(day, key, result)));
    if (r) { apply(r.state); return r.result; }
    return null;
  };
  const complete = () => act(async () => { const r = await call(bridge().lessons.complete(day)); apply(r.state); setFinished(r); });

  const acts = state.activities;
  const liveRemaining = acts.reduce((n, a) => n + (a.requiredMs - elapsedOf(a)), 0);
  const livePercent = dayDone || state.allDone ? 100 : Math.min(99, Math.floor(acts.reduce((n, a) => {
    const e = elapsedOf(a);
    return n + (a.taskDone && e >= a.requiredMs ? a.requiredMs : a.requiredMs * (0.8 * Math.min(1, e / a.requiredMs) + 0.2 * (a.taskDone ? 1 : 0)));
  }, 0) / state.totalMs * 100));
  const cur = acts.find((a) => a.key === selected) ?? acts[0];
  const curIdx = acts.indexOf(cur);
  const curElapsed = elapsedOf(cur);
  const timeUp = curElapsed >= cur.requiredMs;
  const enabled = dayDone || cur.running || timeUp;
  const Comp = COMPONENTS[cur.key];
  const reachable = (a: ActivityState) => dayDone || a.done || a.key === state.currentKey;
  const nextAct = acts[curIdx + 1];

  return (
    <div className="page lesson-page">
      <div className="lesson-head">
        <div className="flex1 min0">
          <Link to="/lessons" className="back-link">← {t('daily.msg.backToCourse')}</Link>
          <span className="tag tag-next">{t('daily.dayOf', { n: day, t: 7 })}</span>
          <h1 data-testid="day-title">{content.title[lang]}</h1>
          <p className="muted"><strong>{t('daily.goal')}:</strong> {content.goal[lang]}</p>
        </div>
        <div className="card day-meter" data-testid="day-meter">
          <div className="row-between"><span>{t('daily.dailyProgress')}</span><strong data-testid="day-percent" dir="ltr">{fmt(livePercent)}%</strong></div>
          <div className="bar"><span style={{ inlineSize: `${livePercent}%` }} /></div>
          <div className="row-between muted"><span>{t('daily.remainingTotal')}</span><span dir="ltr" data-testid="day-remaining">{mmss(liveRemaining)}</span></div>
        </div>
      </div>
      {resumed && !dayDone && <div className="alert alert-ok" onClick={() => setResumed(false)} data-testid="resumed">✓ {t('daily.msg.resumed')}</div>}
      {dayDone && <div className="alert alert-ok">{t('daily.msg.alreadyCompleted')}</div>}

      <div className="lesson-grid">
        <nav className="stepper" aria-label="activities">
          {acts.map((a, i) => {
            const e = elapsedOf(a);
            return (
              <button key={a.key} type="button" disabled={!reachable(a)} onClick={() => setSelected(a.key)} data-testid={`step-${a.key}`}
                className={`step ${a.key === cur.key ? 'selected' : ''} ${a.done ? 'done' : ''} ${a.running ? 'running' : ''}`}>
                <span className="step-icon">{a.done ? <Icon name="check" size={16} /> : reachable(a) ? <Icon name={ACT_ICON[a.key]} size={16} /> : <Icon name="lock" size={14} />}</span>
                <span className="step-body"><span className="step-title">{fmt(i + 1)}. {a.title[lang]}</span><span className="step-time" dir="ltr">{a.done ? `${a.minutes}:00 ✓` : mmss(a.requiredMs - e)}</span></span>
                <span className="step-bar"><span style={{ inlineSize: `${(e / a.requiredMs) * 100}%` }} /></span>
              </button>
            );
          })}
          <div className="card tip-card"><h3>💡 {t('daily.tip')}</h3><p className="small">{content.grammarTip[lang]}</p></div>
        </nav>

        <div className="lesson-main">
          <TimerCard act={{ ...cur, running: cur.running && !timeUp }} elapsed={curElapsed} readOnly={dayDone || cur.done} busy={busy} onStart={() => start(cur.key)} onPause={() => pause(cur.key)} />
          {actionError && <div className="alert alert-error" data-testid="action-error">{actionError}</div>}
          {!dayDone && cur.done && (
            <div className="alert alert-ok row-between" data-testid="activity-done">
              <span>{t('daily.msg.activityDone')}</span>
              {nextAct && !state.allDone && <button type="button" className="btn btn-primary" onClick={() => setSelected(nextAct.key)} data-testid="next-activity">{t('daily.msg.next')}</button>}
            </div>
          )}
          {!dayDone && !cur.done && cur.taskDone && !timeUp && <div className="alert alert-warn">{t('daily.msg.taskDoneTimeLeft')}</div>}
          {!dayDone && !cur.done && !cur.taskDone && timeUp && <div className="alert alert-warn">{t('daily.msg.timeUpTaskLeft')}</div>}
          {state.allDone && !dayDone && (
            <section className="card complete-card" data-testid="all-done">
              <p><strong>{t('daily.msg.allDone')}</strong></p>
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={complete} disabled={busy} data-testid="complete-lesson"><Icon name="check" /> {t('daily.msg.completeLesson')}</button>
            </section>
          )}
          <section className="card activity-card">
            <div className={`activity-wrap ${enabled ? '' : 'locked'}`}>
              <DraftProvider key={cur.key} day={day} activity={cur.key} initial={drafts[cur.key]} readOnly={dayDone || cur.taskDone}>
                <Comp content={content} act={cur} enabled={enabled && !dayDone} readOnly={dayDone || cur.taskDone} userName={session?.user.name ?? ''} submit={submit(cur.key)} />
              </DraftProvider>
              {!enabled && (
                <div className="activity-overlay" data-testid="activity-overlay">
                  <div className="overlay-box">
                    <Icon name={cur.started ? 'pause' : 'play'} size={30} />
                    <p>{cur.started ? t('daily.overlay.paused') : t('daily.overlay.notStarted')}</p>
                    <button type="button" className="btn btn-primary btn-lg" onClick={() => start(cur.key)} disabled={busy} data-testid="overlay-start">{cur.started ? t('daily.timer.resume') : t('daily.timer.start')}</button>
                  </div>
                </div>
              )}
            </div>
          </section>
          <p className="hint center">💾 {t('daily.msg.saved')}</p>
        </div>
      </div>
    </div>
  );
}
