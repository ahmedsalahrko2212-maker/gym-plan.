import { useState } from 'react';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { speakTutor } from './audio.js';

export default function TutorReport({ session, voiceMode }) {
  const { t, fmt } = useI18n();
  const rep = session.report;
  const s = rep.stats;
  const ai = rep.ai;
  const [saved, setSaved] = useState(null);
  const save = async () => setSaved((await api('POST', `/api/tutor/sessions/${session.id}/save-words`, { today: today() })).added);
  const say = (x) => speakTutor(x, { mode: voiceMode });

  return (
    <div className="tutor-report" data-testid="tutor-report">
      <h2 className="section-title"><Icon name="chart" /> {t('tutor.r.title')}</h2>
      {rep.aiError && <div className="alert alert-warn">{t('tutor.r.aiMissing')}</div>}
      <div className="stats-grid five">
        <Tile id="sentences" label={t('tutor.r.sentences')} value={fmt(s.sentences)} tone="cyan" icon="chat" />
        <Tile id="words" label={t('tutor.r.newWords')} value={fmt(rep.words.length)} tone="violet" icon="words" />
        <Tile id="corrections" label={t('tutor.r.corrections')} value={fmt(s.corrections)} tone="orange" icon="refresh" />
        <Tile id="pron" label={t('tutor.r.pron')} value={s.pronunciation ? `${fmt(s.pronunciation.pronScore)}/100` : '—'} tone="green" icon="mic" />
        <Tile id="level" label={t('tutor.r.level')} value={ai?.level || '—'} tone="pink" icon="star" sub={`${fmt(s.minutes)} ${t('tutor.r.minutes')}`} />
      </div>

      {ai && (<>
        <div className="card"><h3 className="section-title">{t('tutor.r.summary')}</h3><p data-testid="report-summary">{ai.summary_ar}</p><p className="muted">{ai.level_comment_ar}</p>
          {ai.strengths_ar?.length > 0 && (<><h4>{t('tutor.r.strengths')}</h4><ul>{ai.strengths_ar.map((x) => <li key={x}>✓ {x}</li>)}</ul></>)}
        </div>
        <div className="card" data-testid="report-errors">
          <h3 className="section-title">{t('tutor.r.errors')}</h3>
          {ai.recurring_errors.length === 0 ? <p className="muted">{t('tutor.r.noErrors')}</p> : (
            <ul className="err-list">{ai.recurring_errors.map((e, i) => (
              <li key={i}>
                <div className="row-between"><strong>{e.description_ar}</strong><span className="chip chip-soft" dir="ltr">{t('tutor.r.times', { n: e.count })}</span></div>
                <div className="err-pair" dir="ltr"><s>{e.example_wrong}</s> → <strong>{e.example_right}</strong>
                  <button type="button" className="mini-play" onClick={() => say(e.example_right)} aria-label="play"><Icon name="speaker" size={14} /></button></div>
              </li>
            ))}</ul>
          )}
        </div>
      </>)}

      <div className="card" data-testid="report-words">
        <h3 className="section-title">{t('tutor.r.words')}</h3>
        <div className="kw-list two">
          {rep.words.map((w) => (
            <button key={w.en} type="button" className="kw-chip" onClick={() => say(w.en)}><strong dir="ltr">{w.en}</strong><span>{w.ar}</span></button>
          ))}
        </div>
        {rep.words.some((w) => w.wordId) && (saved === null
          ? <button type="button" className="btn btn-ghost mt" onClick={save} data-testid="save-words">＋ {t('tutor.r.saveWords')}</button>
          : <div className="alert alert-success mt">{t('tutor.r.saved', { n: saved })}</div>)}
      </div>

      <div className="card" data-testid="report-pron">
        <h3 className="section-title">{t('tutor.r.pronTitle')}</h3>
        {ai?.pronunciation_comment_ar && <p>{ai.pronunciation_comment_ar}</p>}
        {s.pronunciation ? (<>
          <div className="pron-bars">
            {['pronScore', 'accuracy', 'fluency'].map((k) => (
              <div key={k}><small className="muted" dir="ltr">{k}</small><div className="bar"><span style={{ width: `${s.pronunciation[k] || 0}%` }} /></div><small dir="ltr">{fmt(s.pronunciation[k])}</small></div>
            ))}
          </div>
          {s.pronunciation.weakWords.length > 0 && (<><h4>{t('tutor.r.weakWords')}</h4>
            <div className="chips-wrap">{s.pronunciation.weakWords.map((w) => (
              <button key={w.word} type="button" className="chip chip-soft" onClick={() => say(w.word)} dir="ltr">🔊 {w.word} · {fmt(Math.round(w.accuracy))}</button>
            ))}</div></>)}
        </>) : <p className="muted">{t('tutor.r.noPron')}</p>}
      </div>

      {ai?.next_steps_ar?.length > 0 && <div className="card tip-card"><h3 className="section-title">🎯 {t('tutor.r.next')}</h3><ul>{ai.next_steps_ar.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {session.usage?.estimatedUsd != null && <p className="hint small center" dir="auto">{t('tutor.r.cost', { c: session.usage.estimatedUsd.toFixed(3) })}</p>}
    </div>
  );
}

function Tile({ id, label, value, sub, tone, icon }) {
  return (
    <div className={`card stat tone-${tone}`} data-testid={`rep-${id}`}>
      <span className="stat-icon"><Icon name={icon} /></span>
      <div><div className="stat-label">{label}</div><div className="stat-value" dir="ltr">{value}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
    </div>
  );
}
