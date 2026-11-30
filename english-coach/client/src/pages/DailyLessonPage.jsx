import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useAuth } from '../AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import TimerCard from '../daily/TimerCard.jsx';
import { clearDrafts, mmss } from '../daily/useDraft.js';
import { stopSpeaking } from '../speech.js';
import ListeningActivity from '../daily/ListeningActivity.jsx';
import VocabularyActivity from '../daily/VocabularyActivity.jsx';
import VideoActivity from '../daily/VideoActivity.jsx';
import ConversationActivity from '../daily/ConversationActivity.jsx';
import ReviewActivity from '../daily/ReviewActivity.jsx';
import QuizActivity from '../daily/QuizActivity.jsx';

const COMPONENTS = {
  listening: ListeningActivity, vocabulary: VocabularyActivity, video: VideoActivity,
  conversation: ConversationActivity, review: ReviewActivity, quiz: QuizActivity,
};
const HEARTBEAT_MS = 10_000;

export default function DailyLessonPage() {
  const { day } = useParams();
  const dayNo = Number(day);
  const { t, pick, fmt } = useI18n();
  const { user } = useAuth();
  const [content, setContent] = useState(null);
  const [state, setState] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(null);
  const [resumed, setResumed] = useState(false);
  const [, setTick] = useState(0);
  const syncing = useRef(false);
  const stateRef = useRef(null);
  const draftPrefix = `ec_d_${user.id}_${dayNo}_`;

  const apply = useCallback((s) => { setState(s); stateRef.current = s; setFetchedAt(Date.now()); }, []);

  const load = useCallback(async (first = false) => {
    try {
      const d = await api('GET', `/api/daily/${dayNo}?today=${today()}`);
      if (first) {
        setContent(d.content);
        const s = d.state;
        setSelected(s.currentKey || s.activities[s.activities.length - 1].key);
        if (s.status === 'in_progress' && s.activities.some((a) => a.started)) setResumed(true);
      }
      apply(d.state);
    } catch (e) { setError(e.code); }
  }, [dayNo, apply]);

  useEffect(() => { load(true); }, [load]);

  const running = state?.activities.find((a) => a.running);
  const elapsedOf = (a) => (a.running ? Math.min(a.requiredMs, a.elapsedMs + (Date.now() - fetchedAt)) : a.elapsedMs);

  // Tick the clock while a timer runs; heartbeat keeps the server timer alive.
  useEffect(() => {
    if (!running) return undefined;
    const tick = setInterval(() => setTick((n) => n + 1), 500);
    const beat = setInterval(async () => {
      try { apply((await api('POST', `/api/daily/${dayNo}/heartbeat`, { today: today() })).state); } catch { /* retry next beat */ }
    }, HEARTBEAT_MS);
    return () => { clearInterval(tick); clearInterval(beat); };
  }, [running?.key, dayNo, apply]); // eslint-disable-line react-hooks/exhaustive-deps

  // When the countdown hits zero, sync with the server (it stops the timer).
  if (running && elapsedOf(running) >= running.requiredMs && !syncing.current) {
    syncing.current = true;
    api('POST', `/api/daily/${dayNo}/heartbeat`, { today: today() })
      .then((r) => apply(r.state)).catch(() => {}).finally(() => { syncing.current = false; });
  }

  // Coming back to the tab → refresh. Closing the page → pause the timer immediately.
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    const onHide = () => {
      const r = stateRef.current?.activities.find((a) => a.running);
      if (r && navigator.sendBeacon) {
        navigator.sendBeacon(`/api/daily/${dayNo}/activity/${r.key}/pause`, new Blob([JSON.stringify({ today: today() })], { type: 'application/json' }));
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
      // Leaving the page inside the app also pauses.
      const r = stateRef.current?.activities.find((a) => a.running);
      if (r) api('POST', `/api/daily/${dayNo}/activity/${r.key}/pause`, { today: today() }).catch(() => {});
      stopSpeaking();
    };
  }, [dayNo, load]);

  if (error) {
    const msg = error === 'come_back_tomorrow' ? t('daily.msg.tomorrow') : error === 'day_locked' ? t('daily.msg.locked') : t(`errors.${error}`);
    return (
      <div className="page narrow"><div className="card cta-card" data-testid="day-blocked">
        <div className="cta-icon"><Icon name={error === 'come_back_tomorrow' ? 'clock' : 'lock'} size={30} /></div>
        <p>{msg}</p>
        {error === 'placement_required'
          ? <Link className="btn btn-primary" to="/placement">{t('dash.startPlacement')}</Link>
          : <Link className="btn btn-primary" to="/lesson">{t('daily.msg.backToCourse')}</Link>}
      </div></div>
    );
  }
  if (!content || !state) return <div className="center-block"><div className="spinner" /></div>;

  const dayDone = state.status === 'completed';

  if (finished) {
    return (
      <div className="page narrow">
        <div className="card result-card" data-testid="lesson-complete">
          <div className="result-badge">🎉</div>
          <h1>{t('daily.msg.completedTitle')}</h1>
          <p className="muted">{t('daily.msg.completedText')}</p>
          {finished.overview.finished && <div className="alert alert-success">{t('daily.msg.courseFinished')}</div>}
          <div className="summary-grid">
            {state.activities.filter((a) => a.result?.total).map((a) => (
              <div key={a.key} className="summary-item"><span>{pick(a.title)}</span><strong>{fmt(a.result.score)}/{fmt(a.result.total)}</strong></div>
            ))}
          </div>
          <div className="row-gap">
            <Link to="/dashboard" className="btn btn-primary btn-lg" data-testid="go-dashboard">{t('daily.msg.backHome')}</Link>
            <Link to="/lesson" className="btn btn-ghost btn-lg">{t('daily.msg.backToCourse')}</Link>
          </div>
        </div>
      </div>
    );
  }

  // ----- actions -----
  const act = async (fn) => {
    setBusy(true); setActionError('');
    try { return await fn(); } catch (e) { setActionError(t(`errors.${e.code}`)); return null; } finally { setBusy(false); }
  };
  const start = (key) => act(async () => apply((await api('POST', `/api/daily/${dayNo}/activity/${key}/start`, { today: today() })).state));
  const pause = (key) => act(async () => { stopSpeaking(); apply((await api('POST', `/api/daily/${dayNo}/activity/${key}/pause`, { today: today() })).state); });
  const submit = (key) => (result) => act(async () => {
    const r = await api('POST', `/api/daily/${dayNo}/activity/${key}/task`, { today: today(), result });
    apply(r.state);
    return r.result;
  });
  const complete = () => act(async () => {
    const r = await api('POST', `/api/daily/${dayNo}/complete`, { today: today() });
    clearDrafts(draftPrefix);
    apply(r.state);
    setFinished(r);
  });

  // ----- live numbers -----
  const acts = state.activities;
  const liveRemaining = acts.reduce((n, a) => n + (a.requiredMs - elapsedOf(a)), 0);
  const livePercent = dayDone ? 100 : state.allDone ? 100 : Math.min(99, Math.floor(acts.reduce((n, a) => {
    const e = elapsedOf(a);
    const done = a.taskDone && e >= a.requiredMs;
    return n + (done ? a.requiredMs : a.requiredMs * (0.8 * Math.min(1, e / a.requiredMs) + 0.2 * (a.taskDone ? 1 : 0)));
  }, 0) / state.totalMs * 100));

  const cur = acts.find((a) => a.key === selected) || acts[0];
  const curIdx = acts.indexOf(cur);
  const curElapsed = elapsedOf(cur);
  const timeUp = curElapsed >= cur.requiredMs;
  const enabled = dayDone || cur.running || timeUp;
  const Comp = COMPONENTS[cur.key];
  const reachable = (a) => dayDone || a.done || a.key === state.currentKey;
  const nextAct = acts[curIdx + 1];

  return (
    <div className="page lesson-page">
      <div className="lesson-head">
        <div className="flex1">
          <Link to="/lesson" className="back-link">← {t('daily.msg.backToCourse')}</Link>
          <span className="chip">{t('daily.dayOf', { n: dayNo, t: 7 })}</span>
          <h1 className="page-title" data-testid="day-title">{pick(content.title)}</h1>
          <p className="muted"><strong>{t('daily.goal')}:</strong> {pick(content.goal)}</p>
        </div>
        <div className="day-meter card" data-testid="day-meter">
          <div className="meter-row"><span>{t('daily.dailyProgress')}</span><strong data-testid="day-percent" dir="ltr">{fmt(livePercent)}%</strong></div>
          <div className="bar"><span style={{ width: `${livePercent}%` }} /></div>
          <div className="meter-row muted"><span>{t('daily.remainingTotal')}</span><span dir="ltr" data-testid="day-remaining">{mmss(liveRemaining)}</span></div>
        </div>
      </div>

      {resumed && !dayDone && <div className="alert alert-success toast" onClick={() => setResumed(false)} data-testid="resumed">✓ {t('daily.msg.resumed')}</div>}
      {dayDone && <div className="alert alert-success">{t('daily.msg.alreadyCompleted')}</div>}

      <nav className="stepper" aria-label="activities">
        {acts.map((a, i) => {
          const e = elapsedOf(a);
          return (
            <button key={a.key} type="button" disabled={!reachable(a)} onClick={() => setSelected(a.key)} data-testid={`step-${a.key}`}
              className={`step ${a.key === cur.key ? 'selected' : ''} ${a.done ? 'done' : ''} ${a.running ? 'running' : ''}`}>
              <span className="step-icon">{a.done ? <Icon name="check" size={16} /> : reachable(a) ? <Icon name={a.icon} size={16} /> : <Icon name="lock" size={14} />}</span>
              <span className="step-body">
                <span className="step-title">{fmt(i + 1)}. {pick(a.title)}</span>
                <span className="step-time" dir="ltr">{a.done ? `${fmt(a.minutes)}:00 ✓` : mmss(a.requiredMs - e)}</span>
              </span>
              <span className="step-bar"><span style={{ width: `${(e / a.requiredMs) * 100}%` }} /></span>
            </button>
          );
        })}
      </nav>

      <TimerCard act={{ ...cur, running: cur.running && !timeUp }} elapsed={curElapsed} readOnly={dayDone || cur.done} busy={busy}
        onStart={() => start(cur.key)} onPause={() => pause(cur.key)} />

      {actionError && <div className="alert alert-error" data-testid="action-error">{actionError}</div>}
      {!dayDone && cur.done && (
        <div className="alert alert-success status-row" data-testid="activity-done">
          <span>{t('daily.msg.activityDone')}</span>
          {nextAct && !state.allDone && <button type="button" className="btn btn-primary" onClick={() => setSelected(nextAct.key)} data-testid="next-activity">{t('daily.msg.next')} <Icon name="arrow" size={16} className="flip-rtl" /></button>}
        </div>
      )}
      {!dayDone && !cur.done && cur.taskDone && !timeUp && <div className="alert alert-warn">{t('daily.msg.taskDoneTimeLeft')}</div>}
      {!dayDone && !cur.done && !cur.taskDone && timeUp && <div className="alert alert-warn">{t('daily.msg.timeUpTaskLeft')}</div>}

      {state.allDone && !dayDone && (
        <div className="card complete-card" data-testid="all-done">
          <p><strong>{t('daily.msg.allDone')}</strong></p>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={complete} disabled={busy} data-testid="complete-lesson">
            <Icon name="check" /> {t('daily.msg.completeLesson')}
          </button>
        </div>
      )}

      <section className="card activity-card">
        <div className={`activity-wrap ${enabled ? '' : 'locked'}`}>
          <Comp key={cur.key} content={content} act={cur} enabled={enabled && !dayDone} readOnly={dayDone || cur.taskDone}
            submit={submit(cur.key)} draft={`${draftPrefix}${cur.key}`} />
          {!enabled && (
            <div className="activity-overlay" data-testid="activity-overlay">
              <div className="overlay-box">
                <Icon name={cur.started ? 'pause' : 'play'} size={30} />
                <p>{cur.started ? t('daily.overlay.paused') : t('daily.overlay.notStarted')}</p>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => start(cur.key)} disabled={busy} data-testid="overlay-start">
                  {cur.started ? t('daily.timer.resume') : t('daily.timer.start')}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="card tip-card">
        <h3 className="section-title">💡 {t('daily.tip')}</h3>
        <p>{pick(content.grammarTip)}</p>
      </div>
      <p className="hint center">{t('daily.msg.saved')}</p>
    </div>
  );
}
