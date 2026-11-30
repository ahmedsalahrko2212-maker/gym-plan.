import { useEffect, useRef, useState } from 'react';
import type { ExamAnswer, ExamItem as Item } from '../../shared/exams';
import type { Question } from '../../shared/words';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { ChoiceList } from '../lessons/parts';
import { WordQuestion } from '../words/WordParts';
import { WavRecorder, speakTutor, stopVoice } from '../tutor/voice';

export type Voice = 'azure' | 'local';
/**
 * One exam / review question. Choices → `onChoose(i)`. Speaking → the recording (16 kHz WAV) goes to the main process,
 * which scores it with Azure against the sentence (`onRecord`), or the learner skips it (`onSkip`).
 */
export default function ExamItem({ item, value, correct, onChoose, onRecord, onSkip, voice, disabled }: {
  item: Item; value?: ExamAnswer; correct?: number; onChoose(i: number): void; onRecord?(wav: Uint8Array): Promise<void>; onSkip?(): void; voice: Voice; disabled?: boolean;
}) {
  const { t, settings, lang } = useApp();
  const say = (text: string, slow = false) => { speakTutor(text, { slow, mode: voice, rate: settings.speechRate }).catch(() => {}); };

  useEffect(() => {
    if (disabled || !item.audio || !(item.kind.startsWith('listen') || item.kind === 'reply')) return undefined;
    const id = setTimeout(() => say(item.audio!), 250);
    return () => { clearTimeout(id); stopVoice(); };
  }, [item.idx, item.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (item.kind.startsWith('word_')) {
    const q = { qid: `exam-${item.idx}`, type: item.kind.slice(5), wordId: '', options: item.options!, word: item.word, ipa: item.ipa, audio: disabled ? undefined : item.audio, ar: item.ar, sentence: item.sentence, hint: item.hint } as Question;
    return <WordQuestion q={q} value={value?.choice} onChange={onChoose} correct={correct} disabled={disabled} />;
  }
  if (item.kind === 'speak') return <SpeakItem item={item} value={value} onRecord={onRecord} onSkip={onSkip} voice={voice} disabled={disabled} />;

  return (
    <div className="exam-item" data-testid="exam-item" data-kind={item.kind}>
      <p className="q-prompt-sm">{t(`exams.take.prompts.${item.kind}`)}</p>
      <div className="wq-stem">
        {item.audio && (
          <div className="row center-row">
            <button type="button" className="btn btn-primary" onClick={() => say(item.audio!)} data-testid="item-play"><Icon name="speaker" size={18} /> {t('exams.take.listen')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => say(item.audio!, true)}>🐢 {t('exams.take.slow')}</button>
          </div>
        )}
        {item.kind === 'reply' && <div className="wq-sentence" dir="ltr">🧑‍🏫 “{item.text}”</div>}
        {item.kind === 'read_meaning' && <div className="wq-sentence" dir="ltr">{item.text}</div>}
        {item.kind === 'ar_to_en' && <div className="wq-ar">{item.ar}</div>}
        {item.kind === 'situation' && <div className="situation-box">💬 {item.situation?.[lang]}</div>}
      </div>
      <ChoiceList options={item.options!} value={value?.choice} onChange={onChoose} correct={correct} disabled={disabled} testid="exam-option" />
    </div>
  );
}

function SpeakItem({ item, value, onRecord, onSkip, voice, disabled }: { item: Item; value?: ExamAnswer; onRecord?(wav: Uint8Array): Promise<void>; onSkip?(): void; voice: Voice; disabled?: boolean }) {
  const { t, fmt, settings } = useApp();
  const [state, setState] = useState<'idle' | 'recording' | 'scoring'>('idle');
  const [level, setLevel] = useState(0);
  const [micErr, setMicErr] = useState(false);
  const rec = useRef<WavRecorder | null>(null);
  useEffect(() => () => rec.current?.cancel(), []);
  const say = (slow: boolean) => { speakTutor(item.ref!, { slow, mode: voice, rate: settings.speechRate }).catch(() => {}); };

  const stop = async () => {
    const r = rec.current; rec.current = null;
    if (!r) return;
    setState('scoring');
    try { const { wav } = await r.stop(); await onRecord?.(wav); } finally { setState('idle'); setLevel(0); }
  };
  const toggle = async () => {
    if (state === 'recording') return stop();
    stopVoice(); setMicErr(false);
    try { const r = new WavRecorder({ deviceId: settings.microphoneId, onLevel: setLevel, onAutoStop: () => { stop(); }, maxMs: 20_000 }); await r.start(); rec.current = r; setState('recording'); } catch { setMicErr(true); }
  };

  return (
    <div className="exam-item" data-testid="exam-item" data-kind="speak">
      <p className="q-prompt-sm">{t('exams.take.prompts.speak')}</p>
      <div className="wq-stem">
        <div className="wq-sentence" dir="ltr" data-testid="speak-ref">{item.ref}</div>
        <div className="muted small">{item.ar}</div>
        <div className="row center-row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => say(false)}><Icon name="speaker" size={16} /> {t('exams.take.listen')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => say(true)}>🐢 {t('exams.take.slow')}</button>
        </div>
      </div>
      {!disabled && (
        <div className="speak-row">
          {voice === 'azure' && (
            <button type="button" className={`btn btn-lg ${state === 'recording' ? 'btn-primary rec' : 'btn-ghost'}`} onClick={toggle} disabled={state === 'scoring'} data-testid="speak-record">
              <Icon name="mic" size={18} /> {state === 'recording' ? t('exams.take.stop') : state === 'scoring' ? t('exams.take.scoring') : value?.score != null ? t('exams.take.retry') : t('exams.take.record')}
            </button>
          )}
          {state === 'recording' && <span className="mic-level" aria-hidden="true"><span style={{ inlineSize: `${Math.round(level * 100)}%` }} /></span>}
          {onSkip && state === 'idle' && <button type="button" className="link" onClick={onSkip} data-testid="speak-skip">{voice === 'azure' ? t('exams.take.skip') : t('exams.take.skipNoAzure')}</button>}
        </div>
      )}
      {voice === 'local' && !disabled && <p className="hint center small">{t('exams.speechLocal')}</p>}
      {micErr && <div className="alert alert-error small">{t('errors.mic_denied')}</div>}
      {value?.skipped && <div className="alert alert-warn small" data-testid="speak-skipped">{t('exams.take.skipped')}</div>}
      {value?.score != null && (
        <div className={`alert small ${value.score >= 70 ? 'alert-ok' : 'alert-warn'}`} data-testid="speak-score">
          <strong>{t('exams.take.yourScore', { s: fmt(Math.round(value.score)) })}</strong>
          {value.transcript && <div>{t('exams.take.heard')} <span dir="ltr">“{value.transcript}”</span></div>}
          {value.words && value.words.some((w) => w.accuracy < 60) && <div>{t('exams.take.weak')} <span dir="ltr">{value.words.filter((w) => w.accuracy < 60).map((w) => `${w.word} (${w.accuracy})`).join(', ')}</span></div>}
        </div>
      )}
    </div>
  );
}
