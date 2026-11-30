import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { speakTutor, stopVoice } from '../tutor/audio.js';
import ChoiceList from '../daily/ChoiceList.jsx';

/** Listen / slow buttons for one English text (Azure neural voice when configured, else the browser voice). */
export function Say({ text, mode, small = false, testid }) {
  const { t } = useI18n();
  return (
    <span className="say-btns" dir="ltr">
      <button type="button" className={`mini-play ${small ? '' : 'lg'}`} onClick={() => speakTutor(text, { mode })} aria-label={`${t('career.listen')}: ${text}`} title={t('career.listen')} data-testid={testid}>
        <Icon name="speaker" size={small ? 15 : 17} />
      </button>
      <button type="button" className="mini-play slow" onClick={() => speakTutor(text, { mode, slow: true })} aria-label={`${t('career.slow')}: ${text}`} title={t('career.slow')}>🐢</button>
    </span>
  );
}

/** A model dialogue: play all (highlighting the current line), play one line, show/hide Arabic. */
export function DialoguePlayer({ dialogue, mode }) {
  const { t, pick } = useI18n();
  const [showAr, setShowAr] = useState(true);
  const [current, setCurrent] = useState(-1);
  const playing = useRef(false);
  useEffect(() => () => { playing.current = false; stopVoice(); }, []);

  const playAll = async () => {
    if (playing.current) { playing.current = false; stopVoice(); setCurrent(-1); return; }
    playing.current = true;
    for (let i = 0; i < dialogue.lines.length; i++) {
      if (!playing.current) return;
      setCurrent(i);
      await speakTutor(dialogue.lines[i].en, { mode }); // eslint-disable-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 300)); // eslint-disable-line no-await-in-loop
    }
    playing.current = false;
    setCurrent(-1);
  };

  return (
    <div className="dialogue" data-testid="dialogue">
      {dialogue.title && <h3 className="dl-title">{pick(dialogue.title)}</h3>}
      <div className="row-gap">
        <button type="button" className="btn btn-primary" onClick={playAll} data-testid="dialogue-play"><Icon name={current >= 0 ? 'pause' : 'play'} size={18} /> {current >= 0 ? t('career.stop') : t('career.playAll')}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setShowAr(!showAr)} aria-pressed={!showAr} data-testid="dialogue-ar">{showAr ? t('career.hideAr') : t('career.showAr')}</button>
      </div>
      <ol className="dl-lines">
        {dialogue.lines.map((l, i) => {
          const who = dialogue.cast[l.who];
          return (
            <li key={i} className={`dl-line who-${l.who} ${current === i ? 'now' : ''}`} data-testid="dialogue-line">
              <span className="dl-avatar" aria-hidden="true">{who.emoji}</span>
              <div className="dl-bubble">
                <small className="muted" dir="ltr">{who.name}</small>
                <div className="dl-en" dir="ltr">{l.en} <Say text={l.en} mode={mode} small /></div>
                {showAr && <div className="dl-ar" dir="rtl">{l.ar}</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Key phrases / work terms with meaning, when to use them, and audio. */
export function PhraseList({ items, mode }) {
  const { t, pick } = useI18n();
  return (
    <ul className="phrase-list" data-testid="phrase-list">
      {items.map((x) => (
        <li key={x.en} className="phrase-item">
          <div className="ph-top">
            <strong dir="ltr" className="ph-en">{x.en}</strong>
            <Say text={x.en} mode={mode} small />
          </div>
          <div className="ph-ar">{x.ar}</div>
          <small className="muted">💡 {t('career.when')} {pick(x.use)}</small>
        </li>
      ))}
    </ul>
  );
}

/** Multiple-choice quiz; answers are checked by the server (`onSubmit` returns { score, correct, total, passed, answers }). */
export function CareerQuiz({ questions, onSubmit, mode, pass }) {
  const { t, pick, fmt } = useI18n();
  const [ans, setAns] = useState(() => questions.map(() => null));
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const left = ans.filter((a) => a == null).length;

  const submit = async () => {
    setBusy(true);
    try { setRes(await onSubmit(ans)); } finally { setBusy(false); }
  };
  const retry = () => { setRes(null); setAns(questions.map(() => null)); };

  return (
    <div className="career-quiz" data-testid="career-quiz">
      <p className="muted">{t('career.quizIntro', { p: pass })}</p>
      <ol className="cq-list">
        {questions.map((qq, i) => (
          <li key={qq.idx} className="card cq-item" data-testid="cq-item">
            <div className="cq-prompt">
              {qq.kind === 'phrase'
                ? <><span className="muted small">{t('career.whatMeans')}</span><strong dir="ltr">{qq.prompt.en}</strong><Say text={qq.audio} mode={mode} small /></>
                : <strong>{pick(qq.prompt)}</strong>}
            </div>
            <ChoiceList options={qq.options} value={ans[i] ?? undefined} correct={res ? res.answers[i] : undefined} disabled={Boolean(res)}
              onChange={(k) => setAns((a) => a.map((v, j) => (j === i ? k : v)))} testid="cq-option" />
          </li>
        ))}
      </ol>
      {res ? (
        <div className={`alert ${res.passed ? 'alert-success' : 'alert-warn'}`} data-testid="cq-result">
          <strong>{t('career.result', { s: fmt(res.score), c: fmt(res.correct), t: fmt(res.total) })}</strong>
          <div>{res.passed ? t('career.passed') : t('career.notPassed', { p: pass })}</div>
          <button type="button" className="btn btn-ghost mt" onClick={retry} data-testid="cq-retry">{t('career.tryAgain')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary btn-lg" disabled={left > 0 || busy} onClick={submit} data-testid="cq-submit">
          {left > 0 ? t('career.answerAll', { n: fmt(left) }) : t('career.check')}
        </button>
      )}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="seg-tabs" role="tablist">
      {tabs.map((x) => (
        <button key={x.id} type="button" role="tab" aria-selected={value === x.id} className={`seg-tab ${value === x.id ? 'on' : ''}`} onClick={() => onChange(x.id)} data-testid={`tab-${x.id}`}>
          {x.label}
        </button>
      ))}
    </div>
  );
}
