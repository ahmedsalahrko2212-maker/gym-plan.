import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from './ChoiceList.jsx';
import { speak } from '../speech.js';
import { useDraft } from './useDraft.js';

export default function ReviewActivity({ content, act, readOnly, submit, draft }) {
  const { t, fmt } = useI18n();
  const items = content.review.items;
  const [answers, setAnswers] = useDraft(`${draft}:answers`, []);
  const [pos, setPos] = useDraft(`${draft}:pos`, 0);
  const [busy, setBusy] = useState(false);
  const result = act.result;

  if (result || readOnly) {
    return (
      <div className="activity">
        {result && <div className="alert alert-success" data-testid="task-result">{t('daily.review.score', { s: result.score, t: result.total })}</div>}
        <div className="review-summary">
          {items.map((it) => <span key={it.en} className="chip chip-soft" dir="ltr">{it.en} — {it.options[it.answer]}</span>)}
        </div>
      </div>
    );
  }

  const i = Math.min(pos, items.length - 1);
  const it = items[i];
  const chosen = answers[i];
  const answered = chosen !== undefined && chosen !== null;
  const isLast = i === items.length - 1;

  const finish = async () => { setBusy(true); try { await submit({ answers }); } finally { setBusy(false); } };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.review.instructions')}</p>
      <div className="seen-row">
        <span className="chip">{t('daily.review.itemOf', { n: fmt(i + 1), t: fmt(items.length) })}</span>
        <div className="bar flex1"><span style={{ width: `${((i + (answered ? 1 : 0)) / items.length) * 100}%` }} /></div>
      </div>
      <div className="review-card" data-testid="review-card">
        {it.fromEarlierDay && <span className="chip chip-soft">{t('daily.review.earlier')}</span>}
        <div className="word-en big" dir="ltr">{it.en}</div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => speak(it.en, 0.8)}><Icon name="speaker" size={15} /> {it.say}</button>
      </div>
      <ChoiceList options={it.options} value={chosen} correct={answered ? it.answer : undefined}
        onChange={(v) => setAnswers((a) => { const n = [...a]; n[i] = v; return n; })} testid="review-option" />
      <div className="test-nav mt">
        <span />
        {isLast ? (
          <button type="button" className="btn btn-primary" disabled={!answered || busy} onClick={finish} data-testid="task-submit">{t('daily.review.finish')}</button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!answered} onClick={() => setPos(i + 1)} data-testid="review-next">{t('daily.review.next')}</button>
        )}
      </div>
    </div>
  );
}
