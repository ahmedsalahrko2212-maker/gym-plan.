import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import { CareerQuiz, DialoguePlayer, PhraseList, Say, Tabs } from '../career/CareerBits.jsx';

/** One field track: specialised words (→ notebook + spaced repetition), work terms, a work dialogue and a quiz. */
export default function CareerTrackPage() {
  const { id } = useParams();
  const { t, pick, fmt } = useI18n();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('words');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = () => api('GET', `/api/career/tracks/${id}?today=${today()}`).then(setData).catch((e) => setError(e.code));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error && !data) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/career" className="btn btn-ghost">{t('career.back')}</Link></div>;
  if (!data) return <div className="center-block"><div className="spinner" /></div>;

  const tr = data.track;
  const mode = data.speech;
  const save = async (wordId) => {
    setError(''); setMsg('');
    try {
      const r = await api('POST', `/api/career/tracks/${id}/words`, { today: today(), ...(wordId ? { wordId } : {}) });
      setData((d) => ({ ...d, track: { ...d.track, words: d.track.words.map((w) => ({ ...w, state: r.states[w.id] })) } }));
      setMsg(r.added ? t('career.savedN', { n: fmt(r.added) }) : t('career.savedNone'));
    } catch (e) { setError(e.code); }
  };
  const setField = async () => {
    try { await api('PUT', '/api/career/track', { track: id }); setData((d) => ({ ...d, current: id })); setMsg(t('career.fieldSaved')); } catch (e) { setError(e.code); }
  };
  const allSaved = tr.words.every((w) => w.state);

  return (
    <div className="page narrow">
      <Link to="/career" className="back-link">← {t('career.back')}</Link>
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr.icon} {pick(tr.title)}</h1>
          <p className="muted">{pick(tr.description)}</p>
        </div>
        {data.current === id
          ? <span className="chip chip-success" data-testid="is-current">✓ {t('career.current')}</span>
          : <button type="button" className="btn btn-primary" onClick={setField} data-testid="set-field">{t('career.setField')}</button>}
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'words', label: t('career.tabs.words') }, { id: 'terms', label: t('career.tabs.terms') },
        { id: 'dialogue', label: t('career.tabs.dialogue') }, { id: 'quiz', label: t('career.tabs.quiz') },
      ]} />
      {msg && <div className="alert alert-success" data-testid="career-msg">{msg} {msg !== t('career.fieldSaved') && <Link to="/words/review" className="link">{t('career.reviewNow')}</Link>}</div>}
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      {tab === 'words' && (
        <section>
          <button type="button" className="btn btn-primary" disabled={allSaved} onClick={() => save()} data-testid="save-all">{t('career.saveAll')}</button>
          <ul className="pro-words">
            {tr.words.map((w) => (
              <li key={w.id} className="card pro-word" data-testid="pro-word">
                <div className="pw-top">
                  <div className="min0">
                    <strong className="pw-en" dir="ltr">{w.en}</strong> <span className="ipa" dir="ltr">{w.ipa}</span>
                    <div className="muted small">{w.say} · <strong className="pw-ar">{w.ar}</strong></div>
                  </div>
                  <Say text={w.en} mode={mode} />
                </div>
                <div className="pw-ex" dir="ltr">{w.example} <Say text={w.example} mode={mode} small /></div>
                <div className="muted small" dir="rtl">{w.exampleAr}</div>
                <small className="muted">💡 {pick(w.situation)}</small>
                <div className="pw-foot">
                  {w.state ? <span className="chip chip-success" data-testid="in-notebook">✓ {t('career.inNotebook')}</span>
                    : <button type="button" className="btn btn-ghost btn-sm" onClick={() => save(w.id)} data-testid="save-word">+ {t('career.saveOne')}</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'terms' && <PhraseList items={tr.terms} mode={mode} />}
      {tab === 'dialogue' && <section className="card"><DialoguePlayer dialogue={tr.dialogue} mode={mode} /></section>}
      {tab === 'quiz' && (
        <CareerQuiz key={id} questions={data.quiz} mode={mode} pass={70}
          onSubmit={async (answers) => { const r = await api('POST', `/api/career/tracks/${id}/quiz`, { answers, today: today() }); setData((d) => ({ ...d, progress: r.progress })); return r; }} />
      )}
    </div>
  );
}
