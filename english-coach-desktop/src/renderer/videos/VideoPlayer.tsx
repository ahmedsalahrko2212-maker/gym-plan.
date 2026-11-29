import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import type { Keyword, VideoDetail } from '../../shared/videos';
import { useApp } from '../lib/settings';
import { say, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';

const RATES = [0.5, 0.75, 1, 1.25];
export const fmtTime = (s: number) => { const t = Math.max(0, Math.floor(s || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
type KW = VideoDetail['keywords'][number];

/** Wrap the important words of a sentence so they are highlighted and clickable. */
export function Highlighted({ text, keywords, onWord }: { text: string; keywords: KW[]; onWord?: (k: KW) => void }) {
  if (!keywords.length) return <>{text}</>;
  const sorted = [...keywords].sort((a, b) => b.en.length - a.en.length);
  const re = new RegExp(`\\b(${sorted.map((k) => k.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    const k = sorted.find((x) => x.en.toLowerCase() === m[0].toLowerCase())!;
    parts.push(<button key={i} type="button" className="kw" onClick={(e) => { e.stopPropagation(); onWord?.(k); }} data-testid="kw">{m[0]}</button>);
    last = i + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export interface PlayerHandle { playCue(i: number): void }

/**
 * Video player: bilingual subtitles, repeat / loop a sentence, speed, transcript, keyboard shortcuts.
 * Sources: VP9 WebM + MPEG-4, both transcoded by Wikimedia Commons (streamed, needs internet).
 */
const VideoPlayer = forwardRef<PlayerHandle, { video: VideoDetail; onWatched(): void; onWord(k: Keyword & { wordId: string | null; inNotebook: boolean }): void }>(function VideoPlayer({ video, onWatched, onWord }, ref) {
  const { t, settings } = useApp();
  const v = useRef<HTMLVideoElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stopAt = useRef<number | null>(null);
  const loopCue = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video.duration || 0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [showEn, setShowEn] = useState(true);
  const [showAr, setShowAr] = useState(true);
  const [looping, setLooping] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [nonce, setNonce] = useState(0);
  const cues = video.cues;
  const active = cues.findIndex((c) => time >= c.start && time < c.end);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = v.current;
      if (el && !el.paused) {
        if (loopCue.current !== null && el.currentTime >= cues[loopCue.current].end) el.currentTime = cues[loopCue.current].start;
        else if (stopAt.current !== null && el.currentTime >= stopAt.current) { el.pause(); stopAt.current = null; }
        setTime(el.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cues]);
  useEffect(() => { if (v.current) v.current.playbackRate = rate; }, [rate]);
  useEffect(() => {
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-cue="${active}"]`);
    if (el && box) {
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - el.clientHeight) box.scrollTo({ top: top - 40, behavior: 'smooth' });
    }
  }, [active]);

  const play = useCallback(async () => { stopSpeaking(); try { await v.current?.play(); } catch { /* not ready yet */ } }, []);
  const toggle = () => { if (v.current?.paused) play(); else v.current?.pause(); };
  const seek = (s: number) => { const el = v.current; if (!el) return; el.currentTime = Math.max(0, Math.min(duration || s, s)); setTime(el.currentTime); };
  function playCue(i: number) {
    const c = cues[i];
    if (!c) return;
    loopCue.current = null; setLooping(null);
    stopAt.current = c.end;
    seek(c.start); play();
  }
  useImperativeHandle(ref, () => ({ playCue }));
  const toggleLoop = (i: number) => {
    if (looping === i) { loopCue.current = null; setLooping(null); return; }
    loopCue.current = i; setLooping(i); stopAt.current = null;
    seek(cues[i].start); play();
  };
  const sayCue = (i: number) => { v.current?.pause(); say(cues[i].en, settings.speechRate); };
  const fullscreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else wrap.current?.requestFullscreen(); };

  // keyboard shortcuts (the video timeline always runs left → right)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || document.querySelector('.modal-back')) return;
      if (e.code === 'Space' && tag !== 'BUTTON') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(time - 5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); seek(time + 5); }
      else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) playCue(Math.max(0, active >= 0 ? active : cues.findIndex((c) => c.start > time) - 1));
      else if (e.key.toLowerCase() === 'f' && !e.ctrlKey) fullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const cur = active >= 0 ? cues[active] : null;
  const retry = () => { setError(false); setReady(false); setNonce((n) => n + 1); };
  return (
    <div className="vp">
      <div className="vp-stage" ref={wrap}>
        <video key={nonce} ref={v} className="vp-video" preload="metadata" poster={video.media.poster}
          onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration); setReady(true); }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); onWatched(); }}
          onTimeUpdate={(e) => { const el = e.currentTarget; setTime(el.currentTime); if (el.duration && el.currentTime / el.duration > 0.9) onWatched(); }}
          onError={() => setError(true)} onCanPlay={() => setError(false)} onClick={toggle} data-testid="video">
          <source src={video.media.webm} type='video/webm; codecs="vp9, opus"' />
          {/* errors on <source> do not reach <video>: the last one failing means nothing could play */}
          <source src={video.media.mp4} type="video/mp4" onError={() => setError(true)} />
        </video>
        {!playing && ready && <button type="button" className="vp-bigplay" onClick={play} aria-label="play" data-testid="vp-bigplay"><Icon name="play" size={34} /></button>}
        {cur && (showEn || showAr) && (
          <div className="vp-subs" data-testid="vp-subs">
            {showEn && <div className="vp-sub-en" dir="ltr" data-testid="sub-en">{cur.en}</div>}
            {showAr && <div className="vp-sub-ar" dir="rtl" data-testid="sub-ar">{cur.ar}</div>}
          </div>
        )}
        {error && <div className="vp-error" data-testid="vp-error">{t('videos.player.error')} <button type="button" className="btn btn-sm btn-ghost" onClick={retry} data-testid="vp-reload">{t('videos.player.reload')}</button></div>}
      </div>
      <div className="vp-controls" dir="ltr">
        <button type="button" className="vp-btn" onClick={toggle} aria-label={playing ? 'pause' : 'play'} data-testid="vp-toggle"><Icon name={playing ? 'pause' : 'play'} size={20} /></button>
        <button type="button" className="vp-btn" onClick={() => seek(time - 5)} aria-label="-5s" title="-5s (←)">↺5</button>
        <span className="vp-time" data-testid="vp-time">{fmtTime(time)} / {fmtTime(duration)}</span>
        <input className="vp-seek" type="range" min={0} max={duration || 1} step={0.1} value={Math.min(time, duration || 0)} onChange={(e) => seek(Number(e.target.value))} aria-label="seek" />
        <button type="button" className="vp-btn" onClick={fullscreen} aria-label="fullscreen" title="F">⛶</button>
      </div>
      <div className="vp-options">
        <div className="seg" role="group" aria-label={t('videos.player.speed')}>
          <span className="seg-label">{t('videos.player.speed')}</span>
          {RATES.map((r) => <button key={r} type="button" className={rate === r ? 'on' : ''} onClick={() => setRate(r)} data-testid={`rate-${r}`} dir="ltr">{r}×</button>)}
        </div>
        <label className="check-line"><input type="checkbox" checked={showEn} onChange={(e) => setShowEn(e.target.checked)} data-testid="toggle-en" /> {t('videos.player.subsEn')}</label>
        <label className="check-line"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} data-testid="toggle-ar" /> {t('videos.player.subsAr')}</label>
      </div>
      <div className="transcript" ref={listRef} data-testid="transcript">
        {cues.map((c, i) => (
          <div key={i} data-cue={i} className={`cue ${i === active ? 'active' : ''} ${looping === i ? 'looping' : ''}`} data-testid="cue">
            <button type="button" className="cue-time" onClick={() => { seek(c.start); play(); }} dir="ltr">{fmtTime(c.start)}</button>
            <div className="cue-text">
              {c.who && <small className="muted" dir="ltr">{c.who}</small>}
              <div className="cue-en" dir="ltr"><Highlighted text={c.en} keywords={video.keywords} onWord={onWord} /></div>
              {showAr && <div className="cue-ar" dir="rtl">{c.ar}</div>}
            </div>
            <div className="cue-actions">
              <button type="button" className="icon-btn" onClick={() => playCue(i)} title={t('videos.player.repeat')} aria-label={t('videos.player.repeat')} data-testid="cue-repeat">↻</button>
              <button type="button" className={`icon-btn ${looping === i ? 'on' : ''}`} onClick={() => toggleLoop(i)} title={t('videos.player.loop')} aria-label={t('videos.player.loop')} data-testid="cue-loop">∞</button>
              <button type="button" className="icon-btn" onClick={() => sayCue(i)} title={t('videos.player.say')} aria-label={t('videos.player.say')} data-testid="cue-say"><Icon name="speaker" size={15} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
export default VideoPlayer;
