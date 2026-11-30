import { useEffect, useRef, useState } from 'react';
import type { CareerQuizItem, CareerQuizResult, Phrase } from '../../shared/career';
import type { Cast, Line } from '../../shared/course';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { ChoiceList } from '../lessons/parts';
import { speakTutor, stopVoice } from '../tutor/voice';

export type Voice = 'azure' | 'local';
export function useSay(mode: Voice) {
  const { settings } = useApp();
  return (text: string, slow = false) => speakTutor(text, { mode, slow, rate: settings.speechRate }).catch(() => {});
}

/** Listen / slow buttons for one English text (Azure neural voice when configured, else the Windows voice). */
export function Say({ text, mode, small = false, testid }: { text: string; mode: Voice; small?: boolean; testid?: string }) {
  const { t } = useApp();
  const say = useSay(mode);
  return (
    <span className="say-btns" dir="ltr">
      <button type="button" className={`mini-play ${small ? '' : 'lg'}`} onClick={() => say(text)} aria-label={`${t('career.listen')}: ${text}`} title={t('career.listen')} data-testid={testid}><Icon name="speaker" size={small ? 15 : 17} /></button>
      <button type="button" className="mini-play slow" onClick={() => say(text, true)} aria-label={`${t('career.slow')}: ${text}`} title={t('career.slow')}>🐢</button>
    </span>
  );
}

/** A model dialogue: play all (highlighting the current line), play one line, show/hide Arabic. */
export function DialoguePlayer({ dialogue, mode }: { dialogue: { title?: { ar: string; en: string }; cast: Cast; lines: Line[] }; mode: Voice }) {
  const { t, lang } = useApp();
  const say = useSay(mode);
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
      await say(dialogue.lines[i].en); // eslint-disable-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 300)); // eslint-disable-line no-await-in-loop
    }
    playing.current = false;
    setCurrent(-1);
  };
  return (
    <div data-testid="career-dialogue">
      {dialogue.title && <h3 className="card-title">{dialogue.title[lang]}</h3>}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={playAll} data-testid="dialogue-play"><Icon name={current >= 0 ? 'pause' : 'play'} size={18} /> {current >= 0 ? t('career.stop') : t('career.playAll')}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setShowAr(!showAr)} aria-pressed={!showAr} data-testid="dialogue-ar">{showAr ? t('career.hideAr') : t('career.showAr')}</button>
      </div>
      <ol className="dialogue mt">
        {dialogue.lines.map((l, i) => (
          <li key={i} className={`dline side-${l.who} ${current === i ? 'active' : ''}`} data-testid="dialogue-line">
            <span className="who"><span className="who-emoji">{dialogue.cast[l.who]?.emoji}</span>{dialogue.cast[l.who]?.name}</span>
            <div className="bubble">
              <button type="button" className="mini-play" onClick={() => say(l.en)} aria-label="play"><Icon name="speaker" size={15} /></button>
              <div><div className="en" dir="ltr">{l.en}</div>{showAr && <div className="ar" dir="rtl">{l.ar}</div>}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Key phrases / work terms with meaning, when to use them, and audio. */
export function PhraseList({ items, mode }: { items: Phrase[]; mode: Voice }) {
  const { t, lang } = useApp();
  return (
    <ul className="phrase-list" data-testid="phrase-list">
      {items.map((x) => (
        <li key={x.en} className="card phrase-item">
          <div className="row-between"><strong dir="ltr" className="ph-en">{x.en}</strong><Say text={x.en} mode={mode} small /></div>
          <div className="ph-ar">{x.ar}</div>
          <small className="muted">💡 {t('career.when')} {x.use[lang]}</small>
        </li>
      ))}
    </ul>
  );
}

/** Multiple-choice quiz; the answers are checked in the main process (`onSubmit`). */
export function CareerQuiz({ questions, onSubmit, mode, pass }: { questions: CareerQuizItem[]; onSubmit(a: number[]): Promise<CareerQuizResult>; mode: Voice; pass: number }) {
  const { t, fmt, lang } = useApp();
  const [ans, setAns] = useState<(number | null)[]>(() => questions.map(() => null));
  const [res, setRes] = useState<CareerQuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const left = ans.filter((a) => a == null).length;
  const submit = async () => { setBusy(true); try { setRes(await onSubmit(ans as number[])); } finally { setBusy(false); } };
  const retry = () => { setRes(null); setAns(questions.map(() => null)); };
  return (
    <div className="career-quiz" data-testid="career-quiz">
      <p className="muted">{t('career.quizIntro', { p: pass })}</p>
      <ol className="cq-list">
        {questions.map((qq, i) => (
          <li key={qq.idx} className="card cq-item" data-testid="cq-item">
            <div className="cq-prompt">
              {qq.kind === 'phrase'
                ? <><span className="muted small">{t('career.whatMeans')}</span> <strong dir="ltr">{qq.prompt.en}</strong> <Say text={qq.audio!} mode={mode} small /></>
                : <strong>{qq.prompt[lang]}</strong>}
            </div>
            <ChoiceList options={qq.options} value={ans[i] ?? undefined} correct={res ? res.answers[i] : undefined} disabled={Boolean(res)}
              onChange={(k) => setAns((a) => a.map((v, j) => (j === i ? k : v)))} testid="cq-option" />
          </li>
        ))}
      </ol>
      {res ? (
        <div className={`alert ${res.passed ? 'alert-ok' : 'alert-warn'}`} data-testid="cq-result">
          <strong>{t('career.result', { s: fmt(res.score), c: fmt(res.correct), t: fmt(res.total) })}</strong>
          <div>{res.passed ? t('career.passed') : t('career.notPassed', { p: pass })}</div>
          <button type="button" className="btn btn-ghost mt" onClick={retry} data-testid="cq-retry">{t('career.tryAgain')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary btn-lg" disabled={left > 0 || busy} onClick={submit} data-testid="cq-submit">{left > 0 ? t('career.answerAll', { n: fmt(left) }) : t('career.check')}</button>
      )}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange(id: string): void }) {
  return (
    <div className="row seg-tabs" role="tablist">
      {tabs.map((x) => <button key={x.id} type="button" role="tab" aria-selected={value === x.id} className={`tab-chip ${value === x.id ? 'active' : ''}`} onClick={() => onChange(x.id)} data-testid={`ctab-${x.id}`}>{x.label}</button>)}
    </div>
  );
}
