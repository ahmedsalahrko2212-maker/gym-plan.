import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import ChoiceList from './ChoiceList.jsx';
import { speak } from '../speech.js';
import { useDraft } from './useDraft.js';

export default function QuizActivity({ content, act, readOnly, submit, draft }) {
  const { t, pick } = useI18n();
  const qs = content.quiz;
  const [answers, setAnswers] = useDraft(`${draft}:answers`, {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = act.result;

  const send = async () => {
    if (qs.some((_, i) => answers[i] === undefined)) { setError(t('daily.quiz.answerAll')); return; }
    setError(''); setBusy(true);
    try { await submit({ answers: qs.map((_, i) => answers[i]) }); } finally { setBusy(false); }
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.quiz.instructions')}</p>
      {result && <div className="alert alert-success score-banner" data-testid="task-result">{t('daily.quiz.score', { s: result.score, t: result.total })}</div>}
      {qs.map((q, i) => (
        <div key={i} className="q-block" data-testid="quiz-question">
          <p className="q-prompt-sm">{i + 1}. {pick(q.prompt)}</p>
          {q.type === 'listen' && (
            <button type="button" className="btn btn-listen btn-sm mb" onClick={() => speak(q.audio, 0.85)}><Icon name="speaker" size={16} /> {t('placement.play')}</button>
          )}
          {q.text && <div className="q-text-sm" dir="ltr">{q.text}</div>}
          <ChoiceList options={q.options}
            value={result ? result.answers?.[i] : answers[i]}
            correct={result?.correct ? result.correct[i] : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} testid="quiz-option" />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {!result && !readOnly && (
        <button type="button" className="btn btn-primary btn-block btn-lg" onClick={send} disabled={busy} data-testid="task-submit">{t('daily.quiz.submit')}</button>
      )}
    </div>
  );
}
