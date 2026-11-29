import { useEffect } from 'react';
import type { Question, Topic, WordDto } from '../../shared/words';
import { useApp } from '../lib/settings';
import { say } from '../lib/audio';
import Icon from '../components/Icon';
import { ChoiceList } from '../lessons/parts';

export function StarButton({ on, onClick, small }: { on: boolean; onClick(): void; small?: boolean }) {
  const { t } = useApp();
  return (
    <button type="button" className={`star-btn ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}
      aria-label={on ? t('words.card.unfavorite') : t('words.card.favorite')} title={on ? t('words.card.unfavorite') : t('words.card.favorite')} data-testid="star">
      <svg width={small ? 18 : 22} height={small ? 18 : 22} viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
      </svg>
    </button>
  );
}

/** Full word card: word, IPA, Arabic-letter pronunciation, audio (normal / slow), meaning, example + translation, usage situation. */
export function WordCard({ word, topic, favorite, onFavorite }: { word: WordDto; topic?: Topic; favorite?: boolean; onFavorite?: (() => void) | null }) {
  const { t, lang, settings } = useApp();
  return (
    <article className="word-full" data-testid="word-full">
      <div className="row-between">
        <div className="row">
          {topic && <span className="tag">{topic.icon} {topic.title[lang]}</span>}
          {word.posLabel && <span className="tag tag-next">{word.posLabel[lang]}</span>}
        </div>
        {onFavorite && <StarButton on={Boolean(favorite)} onClick={onFavorite} />}
      </div>
      <h2 className="wf-word" dir="ltr" data-testid="wf-word">{word.en}</h2>
      <div className="wf-pron">
        <span className="ipa" dir="ltr" data-testid="wf-ipa">{word.ipa}</span>
        <span className="muted">{t('words.card.say')} <strong>{word.say}</strong></span>
      </div>
      <div className="row center-row">
        <button type="button" className="btn btn-primary" onClick={() => say(word.en, settings.speechRate * 0.95)} data-testid="wf-listen"><Icon name="speaker" size={18} /> {t('words.card.listen')}</button>
        <button type="button" className="btn btn-ghost" onClick={() => say(word.en, 0.6)}>🐢 {t('words.card.slow')}</button>
      </div>
      <div className="wf-meaning"><small>{t('words.card.meaning')}</small><strong data-testid="wf-meaning">{word.ar}</strong></div>
      <div className="wf-example">
        <div className="wf-label">{t('words.card.example')}</div>
        <div className="row" dir="ltr"><span>{word.example}</span><button type="button" className="mini-play" onClick={() => say(word.example, settings.speechRate)} aria-label="play example"><Icon name="speaker" size={14} /></button></div>
        <div className="muted" dir="rtl">{word.exampleAr}</div>
      </div>
      <div className="wf-situation" data-testid="wf-situation">
        <div className="wf-label">💡 {t('words.card.situation')}</div>
        <p>{word.situation[lang]}</p>
      </div>
    </article>
  );
}

/** One vocabulary question (meaning / listen / reverse / gap); listening plays automatically. */
export function WordQuestion({ q, value, onChange, correct, disabled }: { q: Question; value?: number; onChange(v: number): void; correct?: number; disabled?: boolean }) {
  const { t, settings } = useApp();
  useEffect(() => {
    if (!q.audio) return undefined;
    const id = setTimeout(() => say(q.audio!, settings.speechRate * 0.95), 250);
    return () => clearTimeout(id);
  }, [q.qid]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="wq" data-testid="word-question" data-type={q.type} data-qid={q.qid}>
      <p className="q-prompt-sm">{t(`words.q.${q.type}`)}</p>
      <div className="wq-stem">
        {q.type === 'meaning' && (<>
          <div className="wq-word" dir="ltr">{q.word}</div>
          <div className="ipa" dir="ltr">{q.ipa}</div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => say(q.audio!, settings.speechRate)}><Icon name="speaker" size={14} /> {t('words.q.play')}</button>
        </>)}
        {q.type === 'listen' && <button type="button" className="btn btn-primary btn-lg" onClick={() => say(q.audio!, settings.speechRate * 0.9)} data-testid="wq-play"><Icon name="speaker" size={22} /> {t('words.q.play')}</button>}
        {q.type === 'reverse' && <div className="wq-ar">{q.ar}</div>}
        {q.type === 'gap' && (<><div className="wq-sentence" dir="ltr">{q.sentence}</div><div className="muted small" dir="rtl">{q.hint}</div></>)}
      </div>
      <ChoiceList options={q.options} value={value} onChange={onChange} correct={correct} disabled={disabled} testid="wq-option" />
    </div>
  );
}

export function useDueLabel() {
  const { t, lang } = useApp();
  return (date: string) => {
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
    const d0 = new Date(`${today}T00:00:00Z`).getTime(); const d1 = new Date(`${date}T00:00:00Z`);
    const n = Math.round((d1.getTime() - d0) / 86400000);
    if (n <= 0) return t('words.nb.today');
    if (n === 1) return t('words.nb.tomorrow');
    return `${t('words.nb.inDays', { n })} · ${d1.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  };
}
