import { useEffect } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { speak } from '../speech.js';
import { useDraft } from './useDraft.js';

export default function VocabularyActivity({ content, act, readOnly, enabled, submit, draft }) {
  const { t, fmt } = useI18n();
  const words = content.vocabulary;
  const [seen, setSeen] = useDraft(`${draft}:seen`, []);
  const [flipped, setFlipped] = useDraft(`${draft}:flipped`, []);
  const allSeen = words.every((w) => seen.includes(w.en));

  // Submit automatically once every card has been opened.
  useEffect(() => {
    if (allSeen && enabled && !act.taskDone && !readOnly) submit({ seen });
  }, [allSeen, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (w) => {
    setFlipped((f) => (f.includes(w.en) ? f.filter((x) => x !== w.en) : [...f, w.en]));
    if (!seen.includes(w.en)) { setSeen((s) => [...s, w.en]); speak(w.en, 0.8); }
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.vocabulary.instructions')}</p>
      <div className="seen-row">
        <span className="chip" data-testid="vocab-progress">{t('daily.vocabulary.seen', { s: seen.length, t: words.length })}</span>
        <div className="bar flex1"><span style={{ width: `${(seen.length / words.length) * 100}%` }} /></div>
      </div>
      <div className="flash-grid">
        {words.map((w) => {
          const open = flipped.includes(w.en) || act.taskDone;
          return (
            <div key={w.en} className={`flash ${open ? 'open' : ''} ${seen.includes(w.en) ? 'seen' : ''}`} data-testid="flashcard">
              <button type="button" className="word-play" onClick={() => speak(w.en, 0.8)} aria-label={`play ${w.en}`}><Icon name="speaker" size={18} /></button>
              <button type="button" className="flash-face" onClick={() => flip(w)} data-testid="flip">
                <div className="word-en" dir="ltr">{w.en}</div>
                <div className="say"><small>{t('daily.vocabulary.say')}</small> {w.say}</div>
                {open ? (
                  <div className="flash-back">
                    <div className="word-ar">{w.ar}</div>
                    <div className="example" dir="ltr">{w.example}</div>
                    <div className="example-ar" dir="rtl">{w.exampleAr}</div>
                  </div>
                ) : <span className="flip-hint">{t('daily.vocabulary.flip')} ↻</span>}
              </button>
              {open && <button type="button" className="btn btn-sm btn-ghost" onClick={() => speak(w.example, 0.85)}><Icon name="speaker" size={14} /> {t('daily.vocabulary.example')}</button>}
            </div>
          );
        })}
      </div>
      {act.taskDone && <div className="alert alert-success" data-testid="task-result">{t('daily.vocabulary.done')} ({fmt(words.length)})</div>}
    </div>
  );
}
