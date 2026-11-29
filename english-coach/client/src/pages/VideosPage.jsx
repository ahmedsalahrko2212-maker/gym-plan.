import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { fmtTime } from '../videos/VideoPlayer.jsx';

export default function VideosPage() {
  const { t, pick, fmt } = useI18n();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('GET', '/api/videos').then(setData).catch((e) => setError(e.code)); }, []);
  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;
  if (!data) return <div className="center-block"><div className="spinner" /></div>;

  const level = params.get('level') || data.recommendedLevel;
  const list = data.videos.filter((v) => v.level === level);

  return (
    <div className="page">
      <h1 className="page-title">{t('videos.title')}</h1>
      <p className="muted">{t('videos.subtitle')}</p>

      <div className="level-tabs" role="tablist">
        {data.levels.map((l) => (
          <button key={l.id} type="button" role="tab" aria-selected={level === l.id} className={`level-tab ${level === l.id ? 'active' : ''}`}
            onClick={() => setParams({ level: l.id }, { replace: true })} data-testid={`level-${l.id}`}>
            <span className="lt-name">{pick(l.title)}</span>
            <span className="lt-meta" dir="ltr">{l.cefr} · {fmt(l.completed)}/{fmt(l.total)}</span>
            {data.recommendedLevel === l.id && <span className="lt-rec">{t('videos.recommended')}</span>}
          </button>
        ))}
      </div>

      <p className="hint">{pick(data.levels.find((l) => l.id === level)?.description)}</p>

      <div className="video-grid">
        {list.map((v) => (
          <Link key={v.id} to={`/videos/${v.id}`} className="card video-card" data-testid="video-card" data-video={v.id}>
            <div className="vc-thumb">
              <img src={v.poster} alt="" loading="lazy" />
              <span className="vc-dur" dir="ltr">{fmtTime(v.duration)}</span>
              {v.progress.completed && <span className="vc-done"><Icon name="check" size={16} /></span>}
            </div>
            <div className="vc-body">
              <strong>{pick(v.title)}</strong>
              <small className="muted">{pick(v.topic)}</small>
              <div className="vc-meta">
                <span className="chip chip-soft">{t('videos.sentences', { n: v.cueCount })}</span>
                <span className="chip chip-soft">{t('videos.questions', { n: v.questionCount })}</span>
                {v.progress.bestScore != null && <span className="chip chip-success" dir="ltr">{v.progress.bestScore}/{v.progress.quizTotal}</span>}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <p className="hint small center">{t('videos.sourceNote')}</p>
    </div>
  );
}
