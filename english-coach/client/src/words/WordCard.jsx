import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { speak } from '../speech.js';

export function StarButton({ on, onClick, small }) {
  const { t } = useI18n();
  return (
    <button type="button" className={`star-btn ${on ? 'on' : ''} ${small ? 'small' : ''}`} onClick={onClick}
      aria-pressed={on} aria-label={on ? t('words.card.unfavorite') : t('words.card.favorite')} title={on ? t('words.card.unfavorite') : t('words.card.favorite')} data-testid="star">
      <svg width={small ? 18 : 22} height={small ? 18 : 22} viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
      </svg>
    </button>
  );
}

/** Full word card: word, IPA, Arabic-letter pronunciation, audio, meaning, example + translation, usage situation. */
export default function WordCard({ word, favorite, onFavorite, topic }) {
  const { t, pick } = useI18n();
  return (
    <article className="word-full" data-testid="word-full">
      <div className="wf-top">
        <div className="wf-tags">
          {topic && <span className="chip chip-soft">{topic.icon} {pick(topic.title)}</span>}
          {word.posLabel && <span className="chip">{pick(word.posLabel)}</span>}
        </div>
        {onFavorite && <StarButton on={favorite} onClick={onFavorite} />}
      </div>
      <h2 className="wf-word" dir="ltr" data-testid="wf-word">{word.en}</h2>
      <div className="wf-pron">
        <span className="ipa" dir="ltr" data-testid="wf-ipa">{word.ipa}</span>
        <span className="muted">{t('words.card.say')} <strong>{word.say}</strong></span>
      </div>
      <div className="wf-audio">
        <button type="button" className="btn btn-listen" onClick={() => speak(word.en, 0.85)} data-testid="wf-listen"><Icon name="speaker" size={20} /> {t('words.card.listen')}</button>
        <button type="button" className="btn btn-ghost" onClick={() => speak(word.en, 0.55)}>🐢 {t('words.card.slow')}</button>
      </div>
      <div className="wf-meaning"><small>{t('words.card.meaning')}</small><strong data-testid="wf-meaning">{word.ar}</strong></div>
      <div className="wf-example">
        <div className="wf-label">{t('words.card.example')}</div>
        <div className="wf-ex-en" dir="ltr">
          <span>{word.example}</span>
          <button type="button" className="mini-play" onClick={() => speak(word.example, 0.85)} aria-label="play example"><Icon name="speaker" size={15} /></button>
        </div>
        <div className="wf-ex-ar" dir="rtl">{word.exampleAr}</div>
      </div>
      <div className="wf-situation" data-testid="wf-situation">
        <div className="wf-label">💡 {t('words.card.situation')}</div>
        <p>{pick(word.situation)}</p>
      </div>
    </article>
  );
}
