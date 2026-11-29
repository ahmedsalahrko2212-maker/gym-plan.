import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from './ChoiceList.jsx';
import { speak, speakSequence, stopSpeaking } from '../speech.js';
import { useDraft } from './useDraft.js';

export function Dialogue({ cast, lines, showText, showAr, current, onPlayLine }) {
  return (
    <ol className="dialogue">
      {lines.map((l, i) => (
        <li key={i} className={`dline side-${l.who} ${current === i ? 'active' : ''}`}>
          <span className="who"><span className="who-emoji">{cast[l.who]?.emoji}</span>{cast[l.who]?.name}</span>
          <div className="bubble">
            <button type="button" className="mini-play" onClick={() => onPlayLine(i)} aria-label="play"><Icon name="speaker" size={16} /></button>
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

export default function ListeningActivity({ content, act, readOnly, submit, draft }) {
  const { t, pick } = useI18n();
  const L = content.listening;
  const [answers, setAnswers] = useDraft(`${draft}:answers`, {});
  const [plays, setPlays] = useDraft(`${draft}:plays`, 0);
  const [showText, setShowText] = useState(false);
  const [showAr, setShowAr] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef(null);
  const result = act.result;
  const voiceOf = (l) => (l.who === 'A' ? 0 : 1);

  useEffect(() => () => cancel.current?.(), []);

  const playAll = () => {
    if (playing) { cancel.current?.(); setPlaying(false); setCurrent(-1); return; }
    setPlaying(true);
    cancel.current = speakSequence(L.lines, {
      rate: slow ? 0.65 : 0.9, voiceOf,
      onLine: setCurrent,
      onEnd: () => { setPlaying(false); setCurrent(-1); setPlays((n) => n + 1); },
    });
  };
  const playLine = (i) => { cancel.current?.(); setPlaying(false); setCurrent(i); speak(L.lines[i].en, slow ? 0.65 : 0.9, voiceOf(L.lines[i])).then(() => setCurrent(-1)); };

  const check = async () => {
    if (L.questions.some((_, i) => answers[i] === undefined)) { setError(t('daily.listening.answerAll')); return; }
    setError('');
    stopSpeaking();
    await submit({ answers: L.questions.map((_, i) => answers[i]) });
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.listening.instructions')}</p>
      <div className="context-note">{pick(L.context)}</div>
      <div className="player-bar">
        <button type="button" className="btn btn-listen" onClick={playAll} data-testid="play-dialogue">
          <Icon name={playing ? 'pause' : 'play'} size={20} /> {playing ? t('daily.listening.stop') : t('daily.listening.playAll')}
        </button>
        <label className="toggle"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> 🐢 {t('daily.listening.slow')}</label>
        <label className="toggle"><input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} data-testid="show-text" /> {t('daily.listening.showText')}</label>
        <label className="toggle"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} /> {t('daily.listening.showAr')}</label>
        {plays > 0 && <span className="chip chip-soft">×{plays}</span>}
      </div>
      <Dialogue cast={L.cast} lines={L.lines} showText={showText || Boolean(result)} showAr={showAr} current={current} onPlayLine={playLine} />

      <h3 className="section-title">{t('daily.listening.questions')}</h3>
      {L.questions.map((q, i) => (
        <div key={i} className="q-block" data-testid="listening-question">
          <p className="q-prompt-sm">{i + 1}. {pick(q.prompt)}</p>
          <ChoiceList options={q.options} value={result ? undefined : answers[i]} correct={result ? q.answer : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {result ? (
        <div className="alert alert-success" data-testid="task-result">{t('daily.listening.score', { s: result.score, t: result.total })}</div>
      ) : !readOnly && (
        <button type="button" className="btn btn-primary btn-block" onClick={check} data-testid="task-submit">{t('daily.listening.check')}</button>
      )}
    </div>
  );
}
