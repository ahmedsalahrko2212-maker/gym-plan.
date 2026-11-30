import { useState } from 'react';
import type { TutorSession } from '../../shared/tutor';
import { bridge, call } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon, { type IconName } from '../components/Icon';
import { speakTutor } from './voice';

/** End-of-conversation report: measured numbers + Claude's analysis (level, recurring mistakes, pronunciation, next steps). */
export default function TutorReport({ session, mode }: { session: TutorSession; mode: 'azure' | 'local' }) {
  const { t, fmt, settings } = useApp();
  const rep = session.report!;
  const s = rep.stats;
  const ai = rep.ai;
  const [saved, setSaved] = useState<number | null>(null);
  const save = async () => setSaved((await call(bridge().tutor.saveWords(session.id))).added);
  const say = (x: string) => speakTutor(x, { mode, rate: settings.speechRate });
  return (
    <div className="tutor-report" data-testid="tutor-report">
      <h2 className="card-title"><Icon name="chart" /> {t('tutor.r.title')}</h2>
      {rep.aiError && <div className="alert alert-warn">{t('tutor.r.aiMissing')}</div>}
      <div className="stats five">
        <Tile id="sentences" label={t('tutor.r.sentences')} value={fmt(s.sentences)} tone="cyan" icon="words" />
        <Tile id="words" label={t('tutor.r.newWords')} value={fmt(rep.words.length)} tone="violet" icon="star" />
        <Tile id="corrections" label={t('tutor.r.corrections')} value={fmt(s.corrections)} tone="orange" icon="refresh" />
        <Tile id="pron" label={t('tutor.r.pron')} value={s.pronunciation ? `${fmt(s.pronunciation.pronScore ?? 0)}/100` : '—'} tone="green" icon="mic" />
        <Tile id="level" label={t('tutor.r.level')} value={ai?.level ?? '—'} tone="pink" icon="chart" sub={`${fmt(s.minutes)} ${t('tutor.r.minutes')}`} />
      </div>
      {ai && (<>
        <section className="card"><h3>{t('tutor.r.summary')}</h3><p data-testid="report-summary">{ai.summary_ar}</p><p className="muted">{ai.level_comment_ar}</p>
          {ai.strengths_ar.length > 0 && (<><h4>{t('tutor.r.strengths')}</h4><ul>{ai.strengths_ar.map((x) => <li key={x}>✓ {x}</li>)}</ul></>)}
        </section>
        <section className="card" data-testid="report-errors">
          <h3>{t('tutor.r.errors')}</h3>
          {ai.recurring_errors.length === 0 ? <p className="muted">{t('tutor.r.noErrors')}</p> : (
            <ul className="err-list">{ai.recurring_errors.map((e, i) => (
              <li key={i}>
                <div className="row-between"><strong>{e.description_ar}</strong><span className="tag" dir="ltr">{t('tutor.r.times', { n: e.count })}</span></div>
                <div className="row" dir="ltr"><s>{e.example_wrong}</s> → <strong>{e.example_right}</strong><button type="button" className="mini-play" onClick={() => say(e.example_right)} aria-label="play"><Icon name="speaker" size={14} /></button></div>
              </li>
            ))}</ul>
          )}
        </section>
      </>)}
      <section className="card" data-testid="report-words">
        <h3>{t('tutor.r.words')}</h3>
        <div className="kw-list two">{rep.words.map((w) => <button key={w.en} type="button" className="kw-chip" onClick={() => say(w.en)}><strong dir="ltr">{w.en}</strong><span>{w.ar}</span></button>)}</div>
        {rep.words.some((w) => w.wordId) && (saved === null
          ? <button type="button" className="btn btn-ghost mt" onClick={save} data-testid="save-words">＋ {t('tutor.r.saveWords')}</button>
          : <div className="alert alert-ok" data-testid="words-saved">{t('tutor.r.saved', { n: saved })}</div>)}
      </section>
      <section className="card" data-testid="report-pron">
        <h3>{t('tutor.r.pronTitle')}</h3>
        {ai?.pronunciation_comment_ar && <p>{ai.pronunciation_comment_ar}</p>}
        {s.pronunciation ? (<>
          <div className="pron-bars">
            {(['pronScore', 'accuracy', 'fluency'] as const).map((k) => <div key={k}><small className="muted" dir="ltr">{k}</small><div className="bar"><span style={{ inlineSize: `${s.pronunciation![k] ?? 0}%` }} /></div><small dir="ltr">{fmt(s.pronunciation![k] ?? 0)}</small></div>)}
          </div>
          {s.pronunciation.weakWords.length > 0 && (<><h4>{t('tutor.r.weakWords')}</h4><div className="row">{s.pronunciation.weakWords.map((w) => <button key={w.word} type="button" className="tab-chip" onClick={() => say(w.word)} dir="ltr">🔊 {w.word} · {fmt(Math.round(w.accuracy))}</button>)}</div></>)}
        </>) : <p className="muted">{t('tutor.r.noPron')}</p>}
      </section>
      {ai && ai.next_steps_ar.length > 0 && <section className="card tip-card"><h3>🎯 {t('tutor.r.next')}</h3><ul>{ai.next_steps_ar.map((x) => <li key={x}>{x}</li>)}</ul></section>}
      {session.usage?.estimatedUsd != null && <p className="hint small center" data-testid="report-cost">{t('tutor.r.cost', { c: session.usage.estimatedUsd.toFixed(3) })}</p>}
    </div>
  );
}

function Tile({ id, label, value, sub, tone, icon }: { id: string; label: string; value: string; sub?: string; tone: string; icon: IconName }) {
  return (
    <div className={`card stat tone-${tone}`} data-testid={`rep-${id}`}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div><div className="stat-label">{label}</div><div className="stat-value" dir="ltr">{value}</div>{sub && <div className="muted small">{sub}</div>}</div>
    </div>
  );
}
