import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from './ChoiceList.jsx';
import { speakSequence, speak } from '../speech.js';
import { useDraft } from './useDraft.js';

/** An animated scene: characters speak with TTS while bilingual subtitles play. */
export default function VideoActivity({ content, act, readOnly, submit, draft }) {
  const { t, pick } = useI18n();
  const V = content.video;
  const [idx, setIdx] = useDraft(`${draft}:idx`, 0);
  const [watched, setWatched] = useDraft(`${draft}:watched`, false);
  const [answers, setAnswers] = useDraft(`${draft}:answers`, {});
  const [subsAr, setSubsAr] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef(null);
  const line = V.scenes[idx];
  const last = V.scenes.length - 1;
  const result = act.result;
  const voiceOf = (l) => (l.who === 'A' ? 0 : 1);

  useEffect(() => () => cancel.current?.(), []);
  useEffect(() => { if (idx === last) setWatched(true); }, [idx, last, setWatched]);

  const play = () => {
    if (playing) { cancel.current?.(); setPlaying(false); return; }
    setPlaying(true);
    cancel.current = speakSequence(V.scenes, {
      startAt: idx === last ? 0 : idx, voiceOf, onLine: setIdx,
      onEnd: () => { setPlaying(false); setWatched(true); },
    });
  };
  const go = (n) => { cancel.current?.(); setPlaying(false); setIdx(n); speak(V.scenes[n].en, 0.9, voiceOf(V.scenes[n])); };

  const check = async () => {
    if (!watched) { setError(t('daily.video.watchFirst')); return; }
    if (V.translate.some((_, i) => answers[i] === undefined)) { setError(t('daily.listening.answerAll')); return; }
    setError('');
    await submit({ watched: true, answers: V.translate.map((_, i) => answers[i]) });
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.video.instructions')}</p>
      <div className="scene" data-testid="scene">
        <div className="scene-title">🎬 {pick(V.title)}</div>
        <div className="stage">
          {Object.entries(V.cast).map(([k, c]) => (
            <div key={k} className={`actor ${line.who === k ? 'speaking' : ''}`}>
              <span className="actor-emoji">{c.emoji}</span><span className="actor-name">{c.name}</span>
            </div>
          ))}
        </div>
        <div className="subtitles">
          <div className="sub-en" dir="ltr">{line.en}</div>
          {subsAr && <div className="sub-ar" dir="rtl">{line.ar}</div>}
        </div>
        <div className="scene-progress"><div className="bar"><span style={{ width: `${((idx + 1) / V.scenes.length) * 100}%` }} /></div></div>
        <div className="scene-controls">
          <button type="button" className="btn btn-ghost" onClick={() => go(Math.max(0, idx - 1))} disabled={idx === 0}>{t('daily.video.prev')}</button>
          <button type="button" className="btn btn-listen" onClick={play} data-testid="scene-play"><Icon name={playing ? 'pause' : 'play'} size={18} /> {playing ? t('daily.video.pause') : t('daily.video.play')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => go(Math.min(last, idx + 1))} disabled={idx === last} data-testid="scene-next">{t('daily.video.next')}</button>
        </div>
        <div className="scene-foot">
          <small className="muted">{t('daily.video.line', { n: idx + 1, t: V.scenes.length })}</small>
          <label className="toggle"><input type="checkbox" checked={subsAr} onChange={(e) => setSubsAr(e.target.checked)} /> {t('daily.video.subtitlesAr')}</label>
          {watched && <span className="chip" data-testid="watched">{t('daily.video.watched')}</span>}
        </div>
      </div>

      <h3 className="section-title">{t('daily.video.translate')}</h3>
      {V.translate.map((q, i) => (
        <div key={i} className="q-block" data-testid="translate-question">
          <p className="q-text-sm" dir="ltr">{q.en}</p>
          <ChoiceList options={q.options} value={result ? undefined : answers[i]} correct={result ? q.answer : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {result ? (
        <div className="alert alert-success" data-testid="task-result">{t('daily.listening.score', { s: result.score, t: result.total })}</div>
      ) : !readOnly && (
        <button type="button" className="btn btn-primary btn-block" onClick={check} data-testid="task-submit">{t('daily.video.check')}</button>
      )}
    </div>
  );
}
