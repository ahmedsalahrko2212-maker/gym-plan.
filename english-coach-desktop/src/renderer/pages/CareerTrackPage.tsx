import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { TrackDetail } from '../../shared/career';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { CareerQuiz, DialoguePlayer, PhraseList, Say, Tabs } from '../career/CareerBits';

/** One field track: specialised words (→ notebook + spaced repetition), work terms, a work dialogue and a quiz. */
export default function CareerTrackPage() {
  const id = String(useParams().id);
  const { t, fmt, lang } = useApp();
  const [data, setData] = useState<TrackDetail | null>(null);
  const [tab, setTab] = useState('words');
  const [msg, setMsg] = useState<{ text: string; review: boolean } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { setData(null); call(bridge().career.track(id)).then(setData).catch((e: ApiError) => setError(e.code)); }, [id]);
  if (!data) return error ? <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/career" className="btn btn-ghost">{t('career.back')}</Link></div> : <div className="boot"><div className="spinner" /></div>;

  const tr = data.track;
  const mode = data.speech;
  const save = async (wordId?: string) => {
    setError(''); setMsg(null);
    try {
      const r = await call(bridge().career.saveWords(id, wordId));
      setData((d) => d && ({ ...d, track: { ...d.track, words: d.track.words.map((w) => ({ ...w, state: r.states[w.id] })) } }));
      setMsg(r.added ? { text: t('career.savedN', { n: fmt(r.added) }), review: true } : { text: t('career.savedNone'), review: false });
    } catch (e) { setError((e as ApiError).code); }
  };
  const setField = async () => {
    try { await call(bridge().career.setTrack(id)); setData((d) => d && ({ ...d, current: id })); setMsg({ text: t('career.fieldSaved'), review: false }); } catch (e) { setError((e as ApiError).code); }
  };
  const allSaved = tr.words.every((w) => w.state);
  return (
    <div className="page narrow">
      <Link to="/career" className="back-link">← {t('career.back')}</Link>
      <header className="page-head row-between">
        <div className="min0"><h1>{tr.icon} {tr.title[lang]}</h1><p className="muted">{tr.description[lang]}</p></div>
        {data.current === id ? <span className="tag tag-done" data-testid="is-current">✓ {t('career.current')}</span>
          : <button type="button" className="btn btn-primary" onClick={setField} data-testid="set-field">{t('career.setField')}</button>}
      </header>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'words', label: t('career.tabs.words') }, { id: 'terms', label: t('career.tabs.terms') }, { id: 'dialogue', label: t('career.tabs.dialogue') }, { id: 'quiz', label: t('career.tabs.quiz') }]} />
      {msg && <div className="alert alert-ok" data-testid="career-msg">{msg.text} {msg.review && <Link to="/words/review" className="link">{t('career.reviewNow')}</Link>}</div>}
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}
      {tab === 'words' && (
        <section className="mt">
          <button type="button" className="btn btn-primary" disabled={allSaved} onClick={() => save()} data-testid="save-all">{t('career.saveAll')}</button>
          <ul className="pro-words">
            {tr.words.map((w) => (
              <li key={w.id} className="card pro-word" data-testid="pro-word">
                <div className="row-between">
                  <div className="min0"><strong className="pw-en" dir="ltr">{w.en}</strong> <span className="ipa" dir="ltr">{w.ipa}</span><div className="muted small">{w.say} · <strong className="pw-ar">{w.ar}</strong></div></div>
                  <Say text={w.en} mode={mode} />
                </div>
                <div className="pw-ex" dir="ltr">{w.example} <Say text={w.example} mode={mode} small /></div>
                <div className="muted small" dir="rtl">{w.exampleAr}</div>
                <small className="muted">💡 {w.situation[lang]}</small>
                <div>{w.state ? <span className="tag tag-done" data-testid="in-notebook">✓ {t('career.inNotebook')}</span>
                  : <button type="button" className="btn btn-ghost btn-sm" onClick={() => save(w.id)} data-testid="save-word">＋ {t('career.saveOne')}</button>}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'terms' && <div className="mt"><PhraseList items={tr.terms} mode={mode} /></div>}
      {tab === 'dialogue' && <section className="card mt"><DialoguePlayer dialogue={tr.dialogue} mode={mode} /></section>}
      {tab === 'quiz' && <div className="mt"><CareerQuiz key={id} questions={data.quiz} mode={mode} pass={70} onSubmit={async (answers) => { const r = await call(bridge().career.trackQuiz(id, answers)); setData((d) => d && ({ ...d, progress: r.progress })); return r; }} /></div>}
    </div>
  );
}
