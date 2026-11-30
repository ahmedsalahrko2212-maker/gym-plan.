import { useEffect } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from '../daily/ChoiceList.jsx';
import { speak } from '../speech.js';

/** Renders one vocabulary question (meaning / listen / reverse / gap). */
export default function WordQuestion({ q, value, onChange, correct, disabled }) {
  const { t } = useI18n();
  useEffect(() => { if (q.audio) { const id = setTimeout(() => speak(q.audio, 0.85), 250); return () => clearTimeout(id); } return undefined; }, [q.qid]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="wq" data-testid="word-question" data-type={q.type} data-qid={q.qid}>
      <p className="q-prompt-sm">{t(`words.q.${q.type}`)}</p>
      <div className="wq-stem">
        {q.type === 'meaning' && (<>
          <div className="wq-word" dir="ltr">{q.word}</div>
          <div className="ipa" dir="ltr">{q.ipa}</div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => speak(q.audio, 0.85)}><Icon name="speaker" size={15} /> {t('words.q.play')}</button>
        </>)}
        {q.type === 'listen' && (
          <button type="button" className="btn btn-listen btn-lg" onClick={() => speak(q.audio, 0.8)} data-testid="wq-play"><Icon name="speaker" size={24} /> {t('words.q.play')}</button>
        )}
        {q.type === 'reverse' && <div className="wq-ar">{q.ar}</div>}
        {q.type === 'gap' && (<>
          <div className="wq-sentence" dir="ltr">{q.sentence}</div>
          <div className="muted small" dir="rtl">{q.hint}</div>
        </>)}
      </div>
      <ChoiceList options={q.options} value={value} onChange={onChange} correct={correct} disabled={disabled} testid="wq-option" />
    </div>
  );
}
