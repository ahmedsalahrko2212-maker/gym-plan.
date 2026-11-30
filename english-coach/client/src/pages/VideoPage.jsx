import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import VideoPlayer, { fmtTime } from '../videos/VideoPlayer.jsx';
import ChoiceList from '../daily/ChoiceList.jsx';
import { useDraft } from '../daily/useDraft.js';
import { speak, stopSpeaking } from '../speech.js';

export default function VideoPage() {
  const { id } = useParams();
  const { t, pick } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [popup, setPopup] = useState(null);
  const player = useRef(null);
  const sentWatched = useRef(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setPopup(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    sentWatched.current = false;
    api('GET', `/api/videos/${id}`).then(setData).catch((e) => setError(e.code));
    return () => stopSpeaking();
  }, [id]);

  if (error) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/videos" className="btn btn-ghost">{t('videos.back')}</Link></div>;
  if (!data) return <div className="center-block"><div className="spinner" /></div>;
  const { video, progress } = data;

  const markWatched = async () => {
    if (sentWatched.current || progress.watched) return;
    sentWatched.current = true;
    const r = await api('POST', `/api/videos/${video.id}/watched`, { today: today() });
    setData((d) => ({ ...d, progress: r.progress }));
  };
  const onWord = (k) => { setPopup({ ...k, added: false }); speak(k.en, 0.85); };
  const addWord = async () => {
    const r = await api('POST', `/api/videos/${video.id}/keyword`, { en: popup.en, today: today() });
    setPopup((p) => ({ ...p, added: true, already: !r.added }));
  };

  return (
    <div className="page video-page">
      <Link to={`/videos?level=${video.level}`} className="back-link">← {t('videos.back')}</Link>
      <div className="row-between">
        <h1 className="page-title" data-testid="video-title">{pick(video.title)}</h1>
        <span className="chip">{t(`videos.levelNames.${video.level}`)} · <span dir="ltr">{fmtTime(video.duration)}</span></span>
      </div>
      <p className="muted">{pick(video.summary)}</p>

      <div className="video-layout">
        <div className="card vp-card">
          <VideoPlayer ref={player} video={video} onWatched={markWatched} onWord={onWord} />
        </div>
        <aside className="video-side">
          <div className="card">
            <h3 className="section-title">⭐ {t('videos.keywords')}</h3>
            <div className="kw-list" data-testid="keywords">
              {video.keywords.map((k) => (
                <button key={k.en} type="button" className="kw-chip" onClick={() => onWord(k)} data-testid="kw-chip">
                  <strong dir="ltr">{k.en}</strong><span>{k.ar}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="card tip-card">
            <h3 className="section-title">💡 {t('videos.howTo')}</h3>
            <ul className="howto">{t('videos.howToSteps').map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        </aside>
      </div>

      <Quiz video={video} progress={progress} onProgress={(p) => setData((d) => ({ ...d, progress: p }))} playCue={(i) => player.current?.playCue(i)} />

      <p className="source-note" data-testid="source-note">
        {t('videos.source')}: <a href={video.source.pageUrl} target="_blank" rel="noreferrer">{video.source.title}</a> — {video.source.author} — {' '}
        <a href={video.source.licenseUrl} target="_blank" rel="noreferrer">{video.source.license}</a>, Wikimedia Commons.
        {video.source.note && <> {pick(video.source.note)}</>}
      </p>

      {popup && (
        <div className="modal-back" onClick={() => setPopup(null)} role="presentation">
          <div className="modal card kw-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="kw-popup">
            <button type="button" className="modal-close btn btn-ghost icon-only" onClick={() => setPopup(null)} aria-label="close">✕</button>
            <div className="wq-word" dir="ltr">{popup.en}</div>
            {popup.ipa && <div className="ipa center" dir="ltr">{popup.ipa}</div>}
            <div className="wf-meaning"><strong>{popup.ar}</strong></div>
            {popup.note && <p className="muted">{pick(popup.note)}</p>}
            <div className="row-gap">
              <button type="button" className="btn btn-listen" onClick={() => speak(popup.en, 0.8)}><Icon name="speaker" size={18} /> {t('words.card.listen')}</button>
              {popup.wordId && (popup.added
                ? <span className="chip chip-success" data-testid="kw-added">{popup.already ? t('videos.alreadyInNotebook') : t('videos.addedToNotebook')}</span>
                : <button type="button" className="btn btn-ghost" onClick={addWord} data-testid="kw-add">＋ {t('videos.addToNotebook')}</button>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Quiz({ video, progress, onProgress, playCue }) {
  const { t, pick } = useI18n();
  const [answers, setAnswers] = useDraft(`ec_vq_${video.id}`, {});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const qs = video.questions;

  const submit = async () => {
    if (qs.some((_, i) => answers[i] === undefined)) { setError(t('errors.answer_all_questions')); return; }
    setError('');
    try {
      const r = await api('POST', `/api/videos/${video.id}/quiz`, { answers: qs.map((_, i) => answers[i]), today: today() });
      setResult(r.result); onProgress(r.progress);
    } catch (e) { setError(t(`errors.${e.code}`)); }
  };
  const retry = () => { setResult(null); setAnswers({}); };

  return (
    <section className="card" data-testid="video-quiz">
      <h2 className="section-title"><Icon name="test" /> {t('videos.quizTitle')}</h2>
      {!progress.watched ? (
        <div className="alert alert-warn" data-testid="quiz-locked">🔒 {t('videos.watchFirst')}</div>
      ) : (<>
        {progress.bestScore != null && !result && <p className="muted">{t('videos.bestScore', { s: progress.bestScore, t: progress.quizTotal })}</p>}
        {qs.map((q, i) => (
          <div key={i} className="q-block" data-testid="vq">
            <p className="q-prompt-sm">{i + 1}. {pick(q.prompt)}</p>
            <ChoiceList options={q.options} value={result ? result.answers[i] : answers[i]} correct={result ? result.correct[i] : undefined}
              onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} testid="vq-option" />
            {result && result.cues[i] != null && (
              <button type="button" className="btn btn-sm btn-ghost mt" onClick={() => { playCue(result.cues[i]); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                ↻ {t('videos.hearAgain')}
              </button>
            )}
          </div>
        ))}
        {error && <div className="alert alert-error">{error}</div>}
        {result ? (
          <div className="row-between">
            <div className="alert alert-success score-banner flex1" data-testid="vq-result">{t('videos.score', { s: result.score, t: result.total })}</div>
            <button type="button" className="btn btn-ghost" onClick={retry} data-testid="vq-retry">↻ {t('videos.retry')}</button>
          </div>
        ) : <button type="button" className="btn btn-primary btn-lg btn-block" onClick={submit} data-testid="vq-submit">{t('videos.submit')}</button>}
      </>)}
    </section>
  );
}
