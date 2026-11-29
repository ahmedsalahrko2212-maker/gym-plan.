import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { VideoDetail, VideoProgress, VideoQuizResult } from '../../shared/videos';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { say, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';
import { ChoiceList } from '../lessons/parts';
import VideoPlayer, { fmtTime, type PlayerHandle } from '../videos/VideoPlayer';

type KW = VideoDetail['keywords'][number];

export default function VideoPage() {
  const { id = '' } = useParams();
  const { t, s, lang, settings } = useApp();
  const [data, setData] = useState<{ video: VideoDetail; progress: VideoProgress } | null>(null);
  const [error, setError] = useState('');
  const [popup, setPopup] = useState<(KW & { added?: boolean; already?: boolean }) | null>(null);
  const player = useRef<PlayerHandle>(null);
  const sentWatched = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPopup(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { sentWatched.current = false; call(bridge().videos.detail(id)).then(setData).catch((e: ApiError) => setError(e.code)); return () => stopSpeaking(); }, [id]);
  if (error) return <div className="page narrow"><div className="alert alert-error">{t(`errors.${error}`)}</div><Link to="/videos" className="btn btn-ghost">{t('videos.back')}</Link></div>;
  if (!data) return <div className="boot"><div className="spinner" /></div>;
  const { video, progress } = data;

  const markWatched = async () => {
    if (sentWatched.current || progress.watched) return;
    sentWatched.current = true;
    const p = await call(bridge().videos.watched(video.id));
    setData((d) => d && { ...d, progress: p });
  };
  const onWord = (k: KW) => { setPopup({ ...k }); say(k.en, settings.speechRate); };
  const addWord = async () => {
    const r = await call(bridge().videos.keyword(video.id, popup!.en));
    setPopup((p) => p && { ...p, added: true, already: !r.added, inNotebook: true });
    setData((d) => d && { ...d, video: { ...d.video, keywords: d.video.keywords.map((k) => (k.en === popup!.en ? { ...k, inNotebook: true } : k)) } });
  };

  return (
    <div className="page video-page">
      <Link to={`/videos?level=${video.level}`} className="back-link">← {t('videos.back')}</Link>
      <div className="row-between">
        <h1 data-testid="video-title">{video.title[lang]}</h1>
        <span className="tag tag-next">{t(`videos.levelNames.${video.level}`)} · <span dir="ltr">{fmtTime(video.duration)}</span></span>
      </div>
      <p className="muted">{video.summary[lang]}</p>
      <div className="video-layout">
        <section className="card vp-card"><VideoPlayer ref={player} video={video} onWatched={markWatched} onWord={onWord} /></section>
        <aside className="video-side">
          <section className="card">
            <h3>⭐ {t('videos.keywords')}</h3>
            <div className="kw-list" data-testid="keywords">
              {video.keywords.map((k) => (
                <button key={k.en} type="button" className={`kw-chip ${k.inNotebook ? 'saved' : ''}`} onClick={() => onWord(k)} data-testid="kw-chip">
                  <strong dir="ltr">{k.en}</strong><span>{k.ar}</span>{k.inNotebook && <Icon name="check" size={13} />}
                </button>
              ))}
            </div>
          </section>
          <section className="card tip-card">
            <h3>💡 {t('videos.howTo')}</h3>
            <ul className="howto">{s.videos.howToSteps.map((x) => <li key={x}>{x}</li>)}</ul>
          </section>
        </aside>
      </div>
      <Quiz video={video} progress={progress} onProgress={(p) => setData((d) => d && { ...d, progress: p })} playCue={(i) => player.current?.playCue(i)} />
      <p className="source-note" data-testid="source-note">
        {t('videos.source')}: <a href={video.source.pageUrl} target="_blank" rel="noreferrer">{video.source.title}</a> — {video.source.author} — <a href={video.source.licenseUrl} target="_blank" rel="noreferrer">{video.source.license}</a>, Wikimedia Commons.
      </p>
      {popup && (
        <div className="modal-back" onClick={() => setPopup(null)} role="presentation">
          <div className="modal card kw-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="kw-popup">
            <button type="button" className="icon-btn modal-close" onClick={() => setPopup(null)} aria-label="close"><Icon name="x" size={18} /></button>
            <div className="wq-word center" dir="ltr">{popup.en}</div>
            {popup.ipa && <div className="ipa center" dir="ltr">{popup.ipa}</div>}
            <div className="wf-meaning"><strong>{popup.ar}</strong></div>
            <div className="row center-row">
              <button type="button" className="btn btn-primary" onClick={() => say(popup.en, settings.speechRate * 0.9)}><Icon name="speaker" size={18} /> {t('words.card.listen')}</button>
              {popup.wordId && (popup.added || popup.inNotebook
                ? <span className="tag tag-done" data-testid="kw-added">{popup.already || (!popup.added && popup.inNotebook) ? t('videos.alreadyInNotebook') : t('videos.addedToNotebook')}</span>
                : <button type="button" className="btn btn-ghost" onClick={addWord} data-testid="kw-add">＋ {t('videos.addToNotebook')}</button>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Quiz({ video, progress, onProgress, playCue }: { video: VideoDetail; progress: VideoProgress; onProgress(p: VideoProgress): void; playCue(i: number): void }) {
  const { t, lang } = useApp();
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<VideoQuizResult | null>(null);
  const [error, setError] = useState('');
  const qs = video.questions;
  const submit = async () => {
    if (qs.some((_, i) => answers[i] === undefined)) { setError(t('errors.answer_all_questions')); return; }
    setError('');
    try { const r = await call(bridge().videos.quiz(video.id, qs.map((_, i) => answers[i]))); setResult(r.result); onProgress(r.progress); } catch (e) { setError(t(`errors.${(e as ApiError).code}`)); }
  };
  return (
    <section className="card" data-testid="video-quiz">
      <h2 className="card-title"><Icon name="test" /> {t('videos.quizTitle')}</h2>
      {!progress.watched ? <div className="alert alert-warn" data-testid="quiz-locked">🔒 {t('videos.watchFirst')}</div> : (<>
        {progress.bestScore != null && !result && <p className="muted">{t('videos.bestScore', { s: progress.bestScore, t: progress.quizTotal ?? 0 })}</p>}
        {qs.map((q, i) => (
          <div key={i} className="q-block" data-testid="vq">
            <p className="q-prompt-sm">{i + 1}. {q.prompt[lang]}</p>
            <ChoiceList options={q.options} value={result ? result.answers[i] : answers[i]} correct={result ? result.correct[i] : undefined} onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} testid="vq-option" />
            {result && <button type="button" className="btn btn-sm btn-ghost mt" onClick={() => { playCue(result.cues[i]); document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' }); }} data-testid="hear-again">↻ {t('videos.hearAgain')}</button>}
          </div>
        ))}
        {error && <div className="alert alert-error">{error}</div>}
        {result
          ? <div className="row-between"><div className="alert alert-ok flex1" data-testid="vq-result">{t('videos.score', { s: result.score, t: result.total })}</div><button type="button" className="btn btn-ghost" onClick={() => { setResult(null); setAnswers({}); }} data-testid="vq-retry">↻ {t('videos.retry')}</button></div>
          : <button type="button" className="btn btn-primary btn-lg btn-block" onClick={submit} data-testid="vq-submit">{t('videos.submit')}</button>}
      </>)}
    </section>
  );
}
