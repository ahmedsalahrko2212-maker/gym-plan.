import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from '../daily/ChoiceList.jsx';
import WordQuestion from '../words/WordQuestion.jsx';
import { speakTutor } from '../tutor/audio.js';
import { Recorder, BrowserListener, micSupported, browserRecognitionSupported, unlockAudio } from '../tutor/audio.js';

/** Renders one exam/review item. `onChoose(i)` for choices; `onSpeak({ wav } | { transcript } | { skip })` for speaking. */
export default function ExamItem({ item, value, correct, onChoose, onSpeak, voice, disabled }) {
  const { t, pick } = useI18n();
  const say = (text, slow) => speakTutor(text, { slow, mode: voice });

  useEffect(() => {
    if (item.audio && (item.kind.startsWith('listen') || item.kind === 'reply')) {
      const id = setTimeout(() => say(item.audio, false), 250);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [item.idx, item.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (item.kind.startsWith('word_')) {
    const q = { ...item, type: item.kind.slice(5), qid: `exam-${item.idx}` };
    return <WordQuestion q={q} value={value?.choice} onChange={onChoose} correct={correct} disabled={disabled} />;
  }
  if (item.kind === 'speak') return <SpeakItem item={item} value={value} onSpeak={onSpeak} voice={voice} disabled={disabled} />;

  return (
    <div className="exam-item" data-testid="exam-item" data-kind={item.kind}>
      <p className="q-prompt-sm">{t(`exams.take.prompts.${item.kind}`)}</p>
      <div className="wq-stem">
        {item.audio && (
          <div className="row-gap">
            <button type="button" className="btn btn-listen" onClick={() => say(item.audio, false)} data-testid="item-play"><Icon name="speaker" size={20} /> {t('exams.take.listen')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => say(item.audio, true)}>🐢 {t('exams.take.slow')}</button>
          </div>
        )}
        {item.kind === 'reply' && <div className="wq-sentence" dir="ltr">🧑‍🏫 “{item.text}”</div>}
        {item.kind === 'read_meaning' && <div className="wq-sentence" dir="ltr">{item.text}</div>}
        {item.kind === 'ar_to_en' && <div className="wq-ar">{item.ar}</div>}
        {item.kind === 'situation' && <div className="situation-box">💬 {pick(item.situation)}</div>}
      </div>
      <ChoiceList options={item.options} value={value?.choice} onChange={onChoose} correct={correct} disabled={disabled} testid="exam-option" />
    </div>
  );
}

function SpeakItem({ item, value, onSpeak, voice, disabled }) {
  const { t, fmt } = useI18n();
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = useRef(null);
  const canAzure = voice === 'azure' && micSupported();
  const canBrowser = browserRecognitionSupported();

  const toggle = async () => {
    unlockAudio();
    if (rec) {
      setRec(false); setBusy(true);
      const cur = r.current; r.current = null;
      try {
        if (cur instanceof Recorder) await onSpeak({ wav: (await cur.stop()).wav });
        else await onSpeak({ transcript: await cur.stop() });
      } finally { setBusy(false); }
      return;
    }
    const cur = canAzure ? new Recorder({}) : canBrowser ? new BrowserListener() : null;
    if (!cur) return;
    try { await cur.start(); r.current = cur; setRec(true); } catch { /* mic blocked */ }
  };

  return (
    <div className="exam-item" data-testid="exam-item" data-kind="speak">
      <p className="q-prompt-sm">{t('exams.take.prompts.speak')}</p>
      <div className="wq-stem">
        <div className="wq-sentence" dir="ltr" data-testid="speak-ref">{item.ref}</div>
        <div className="muted small">{item.ar}</div>
        <div className="row-gap">
          <button type="button" className="btn btn-ghost" onClick={() => speakTutor(item.ref, { mode: voice })}><Icon name="speaker" size={16} /> {t('exams.take.listen')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => speakTutor(item.ref, { slow: true, mode: voice })}>🐢 {t('exams.take.slow')}</button>
        </div>
      </div>
      <div className="speak-row">
        {(canAzure || canBrowser) && (
          <button type="button" className={`btn btn-lg ${rec ? 'btn-primary rec' : 'btn-outline'}`} onClick={toggle} disabled={disabled || busy} data-testid="speak-record">
            <Icon name={rec ? 'pause' : 'mic'} size={18} /> {rec ? t('exams.take.stop') : value?.score != null ? t('exams.take.retry') : t('exams.take.record')}
          </button>
        )}
        <button type="button" className="link" onClick={() => onSpeak({ skip: true })} disabled={disabled || rec} data-testid="speak-skip">{t('exams.take.skip')}</button>
      </div>
      {value?.skipped && <div className="alert alert-warn small">{t('exams.take.skipped')}</div>}
      {value?.score != null && (
        <div className={`alert small ${value.score >= 70 ? 'alert-success' : 'alert-warn'}`} data-testid="speak-score">
          <strong>{t('exams.take.yourScore', { s: fmt(Math.round(value.score)) })}</strong> {value.method === 'estimate' && t('exams.take.estimate')}
          {value.transcript && <div>{t('exams.take.heard')} <span dir="ltr">“{value.transcript}”</span></div>}
        </div>
      )}
    </div>
  );
}
