import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { mmss } from './useDraft.js';

export default function TimerCard({ act, elapsed, readOnly, busy, onStart, onPause }) {
  const { t, pick, fmt } = useI18n();
  const remaining = Math.max(0, act.requiredMs - elapsed);
  const pct = Math.min(100, (elapsed / act.requiredMs) * 100);
  const timeUp = remaining === 0;
  const size = 132, stroke = 10, r = (size - stroke) / 2, c = 2 * Math.PI * r;

  return (
    <div className={`timer-card card ${act.running ? 'is-running' : ''}`} data-testid="timer-card">
      <div className="timer-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" strokeWidth={stroke} fill="none" />
          <circle cx={size / 2} cy={size / 2} r={r} stroke={timeUp ? 'var(--success)' : 'var(--primary)'} strokeWidth={stroke} fill="none"
            strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </svg>
        <div className="timer-text">
          <strong dir="ltr" data-testid="timer-remaining">{mmss(remaining)}</strong>
          <small>{timeUp ? t('daily.timer.timeUp') : t('daily.timer.remaining')}</small>
        </div>
      </div>
      <div className="timer-info">
        <div className="timer-title"><Icon name={act.icon} size={22} /> <h2>{pick(act.title)}</h2></div>
        <p className="muted">{fmt(act.minutes)} {t('dash.min')} · {act.running ? <span className="live-dot">{t('daily.timer.running')}</span> : act.started && !timeUp ? t('daily.timer.paused') : ''}</p>
        {!readOnly && !timeUp && (
          act.running ? (
            <button type="button" className="btn btn-ghost btn-lg" onClick={onPause} disabled={busy} data-testid="timer-pause"><Icon name="pause" size={18} /> {t('daily.timer.pause')}</button>
          ) : (
            <button type="button" className="btn btn-primary btn-lg" onClick={onStart} disabled={busy} data-testid={act.started ? 'timer-resume' : 'timer-start'}>
              <Icon name="play" size={18} /> {act.started ? t('daily.timer.resume') : t('daily.timer.start')}
            </button>
          )
        )}
      </div>
    </div>
  );
}
