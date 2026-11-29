import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { VideoLibrary } from '../../shared/videos';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { fmtTime } from '../videos/VideoPlayer';

/** Video library by level (beginner → advanced); your placement level is recommended. */
export default function VideosPage() {
  const { t, fmt, lang } = useApp();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<VideoLibrary | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { call(bridge().videos.library()).then(setData).catch((e: ApiError) => setError(e.code)); }, []);
  if (error) return <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;
  if (!data) return <div className="boot"><div className="spinner" /></div>;
  const level = params.get('level') || data.recommendedLevel;
  const list = data.videos.filter((v) => v.level === level);
  return (
    <div className="page">
      <header className="page-head"><h1>{t('videos.title')}</h1><p className="muted">{t('videos.subtitle')}</p></header>
      <div className="level-tabs" role="tablist">
        {data.levels.map((l) => (
          <button key={l.id} type="button" role="tab" aria-selected={level === l.id} className={`level-tab ${level === l.id ? 'active' : ''}`} onClick={() => setParams({ level: l.id }, { replace: true })} data-testid={`level-${l.id}`}>
            <span className="lt-name">{l.title[lang]}</span>
            <span className="lt-meta" dir="ltr">{l.cefr} · {fmt(l.completed)}/{fmt(l.total)}</span>
            {data.recommendedLevel === l.id && <span className="lt-rec">{t('videos.recommended')}</span>}
          </button>
        ))}
      </div>
      <p className="hint">{data.levels.find((l) => l.id === level)?.description[lang]}</p>
      <div className="video-grid">
        {list.map((v) => (
          <Link key={v.id} to={`/videos/${v.id}`} className="card video-card" data-testid="video-card" data-video={v.id}>
            <div className="vc-thumb">
              <img src={v.poster} alt="" loading="lazy" />
              <span className="vc-dur" dir="ltr">{fmtTime(v.duration)}</span>
              {v.progress.completed && <span className="vc-done"><Icon name="check" size={16} /></span>}
            </div>
            <div className="vc-body">
              <strong>{v.title[lang]}</strong>
              <small className="muted">{v.topic[lang]}</small>
              <div className="row">
                <span className="tag">{t('videos.sentences', { n: v.cueCount })}</span>
                <span className="tag">{t('videos.questions', { n: v.questionCount })}</span>
                {v.progress.bestScore != null && <span className="tag tag-done" dir="ltr">{v.progress.bestScore}/{v.progress.quizTotal}</span>}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <p className="hint small center">{t('videos.sourceNote')}</p>
    </div>
  );
}
