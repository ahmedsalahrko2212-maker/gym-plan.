import type { ActivityState, Cast, Line } from '../../shared/course';
import { useApp } from '../lib/settings';
import { mmss } from '../lib/audio';
import Icon, { type IconName } from '../components/Icon';

export const ACT_ICON: Record<string, IconName> = { listening: 'headphones', vocabulary: 'words', video: 'film', conversation: 'mic', review: 'refresh', quiz: 'test' };

/** Multiple-choice options with feedback (correct answer shown after checking). Keys 1-4 are shown. */
export function ChoiceList({ options, value, onChange, correct, disabled, testid = 'choice' }: {
  options: string[]; value?: number; onChange(i: number): void; correct?: number; disabled?: boolean; testid?: string;
}) {
  const checked = correct !== undefined && correct !== null;
  return (
    <div className="options">
      {options.map((o, i) => {
        let cls = 'option';
        if (value === i) cls += ' selected';
        if (checked && i === correct) cls += ' correct';
        if (checked && value === i && i !== correct) cls += ' wrong';
        return (
          <button key={o} type="button" className={cls} disabled={disabled || checked} onClick={() => onChange(i)} dir="auto" aria-pressed={value === i} data-testid={testid}>
            <span className="opt-key">{i + 1}</span><span>{o}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Circular countdown + start / pause / resume for the current activity. */
export function TimerCard({ act, elapsed, readOnly, busy, onStart, onPause }: {
  act: ActivityState; elapsed: number; readOnly: boolean; busy: boolean; onStart(): void; onPause(): void;
}) {
  const { t, lang, fmt } = useApp();
  const remaining = Math.max(0, act.requiredMs - elapsed);
  const pct = Math.min(100, (elapsed / act.requiredMs) * 100);
  const timeUp = remaining === 0;
  const size = 124; const stroke = 10; const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  return (
    <div className={`card timer-card ${act.running ? 'is-running' : ''}`} data-testid="timer-card">
      <div className="timer-ring" style={{ inlineSize: size, blockSize: size }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" style={{ strokeWidth: stroke }} />
          <circle cx={size / 2} cy={size / 2} r={r} className={timeUp ? 'ring-value ok' : 'ring-value'} style={{ strokeWidth: stroke }}
            strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </svg>
        <div className="ring-text"><strong dir="ltr" data-testid="timer-remaining">{mmss(remaining)}</strong><small>{timeUp ? t('daily.timer.timeUp') : t('daily.timer.remaining')}</small></div>
      </div>
      <div className="timer-info">
        <h2><Icon name={ACT_ICON[act.key]} size={22} /> {act.title[lang]}</h2>
        <p className="muted">{fmt(act.minutes)} {t('dash.min')} · {act.running ? <span className="live-dot">{t('daily.timer.running')}</span> : act.started && !timeUp ? t('daily.timer.paused') : ''}</p>
        {!readOnly && !timeUp && (act.running
          ? <button type="button" className="btn btn-ghost btn-lg" onClick={onPause} disabled={busy} data-testid="timer-pause"><Icon name="pause" size={18} /> {t('daily.timer.pause')}</button>
          : <button type="button" className="btn btn-primary btn-lg" onClick={onStart} disabled={busy} data-testid={act.started ? 'timer-resume' : 'timer-start'}><Icon name="play" size={18} /> {act.started ? t('daily.timer.resume') : t('daily.timer.start')}</button>)}
        <p className="hint small">⌨️ Space: {t('daily.timer.start')} / {t('daily.timer.pause')}</p>
      </div>
    </div>
  );
}

/** Two-person dialogue with per-line play, hideable English text and Arabic translation. */
export function Dialogue({ cast, lines, showText, showAr, current, onPlayLine }: {
  cast: Cast; lines: Line[]; showText: boolean; showAr: boolean; current: number; onPlayLine(i: number): void;
}) {
  return (
    <ol className="dialogue">
      {lines.map((l, i) => (
        <li key={i} className={`dline side-${l.who} ${current === i ? 'active' : ''}`} data-testid="dline">
          <span className="who"><span className="who-emoji">{cast[l.who]?.emoji}</span>{cast[l.who]?.name}</span>
          <div className="bubble">
            <button type="button" className="mini-play" onClick={() => onPlayLine(i)} aria-label="play"><Icon name="speaker" size={15} /></button>
            <div>
              <div className={`en ${showText ? '' : 'blurred'}`} dir="ltr">{l.en}</div>
              {showAr && <div className="ar" dir="rtl">{l.ar}</div>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
