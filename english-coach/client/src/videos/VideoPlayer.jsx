import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { speak, stopSpeaking } from '../speech.js';

const RATES = [0.5, 0.75, 1, 1.25];

export const fmtTime = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** Split a sentence and wrap the important words so they can be highlighted and tapped. */
export function Highlighted({ text, keywords, onWord }) {
  if (!keywords?.length) return text;
  const sorted = [...keywords].sort((a, b) => b.en.length - a.en.length);
  const re = new RegExp(`\\b(${sorted.map((k) => k.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const k = sorted.find((x) => x.en.toLowerCase() === m[0].toLowerCase());
    parts.push(
      <button key={m.index} type="button" className="kw" onClick={(e) => { e.stopPropagation(); onWord?.(k, e); }} data-testid="kw">{m[0]}</button>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * Video player with bilingual subtitles, sentence repeat/loop, speed control and transcript.
 * Sources: VP9 WebM (Chrome/Firefox/Android) + MPEG-4 (Safari/iPhone), both transcoded by Wikimedia Commons.
 */
const VideoPlayer = forwardRef(function VideoPlayer({ video, onWatched, onWord }, ref) {
  const { t } = useI18n();
  const v = useRef(null);
  const wrap = useRef(null);
  const listRef = useRef(null);
  const stopAt = useRef(null);       // pause automatically at this time (sentence repeat)
  const loopCue = useRef(null);      // index of the sentence being looped
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video.duration || 0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [showEn, setShowEn] = useState(true);
  const [showAr, setShowAr] = useState(true);
  const [looping, setLooping] = useState(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const cues = video.cues;
  const active = cues.findIndex((c) => time >= c.start && time < c.end);

  useImperativeHandle(ref, () => ({ playCue: (i) => playCue(i) }));

  // precise stop for "repeat sentence" (timeupdate alone fires only ~4×/s)
  useEffect(() => {
    let raf;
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

  // keep the active sentence visible in the transcript
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-cue="${active}"]`);
    if (el && listRef.current) {
      const box = listRef.current;
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - el.clientHeight) box.scrollTo({ top: top - 40, behavior: 'smooth' });
    }
  }, [active]);

  const play = useCallback(async () => {
    stopSpeaking();
    try { await v.current.play(); } catch { /* autoplay blocked until a tap */ }
  }, []);
  const toggle = () => { if (v.current.paused) play(); else v.current.pause(); };
  const seek = (s) => { v.current.currentTime = Math.max(0, Math.min(duration || s, s)); setTime(v.current.currentTime); };

  function playCue(i) {
    const c = cues[i];
    if (!c) return;
    loopCue.current = null; setLooping(null);
    stopAt.current = c.end;
    seek(c.start);
    play();
  }
  const toggleLoop = (i) => {
    if (looping === i) { loopCue.current = null; setLooping(null); return; }
    loopCue.current = i; setLooping(i); stopAt.current = null;
    seek(cues[i].start); play();
  };
  const sayCue = (i) => { v.current.pause(); speak(cues[i].en, 0.85); };
  const fullscreen = () => {
    const el = wrap.current;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (el.requestFullscreen) el.requestFullscreen();
    else v.current.webkitEnterFullscreen?.(); // iPhone: native player
  };

  const cur = active >= 0 ? cues[active] : null;

  return (
    <div className="vp">
      <div className="vp-stage" ref={wrap}>
        <video
          ref={v} className="vp-video" playsInline preload="metadata" poster={video.media.poster}
          onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration); setReady(true); }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); onWatched?.(); }}
          onTimeUpdate={(e) => { setTime(e.currentTarget.currentTime); if (e.currentTarget.duration && e.currentTarget.currentTime / e.currentTarget.duration > 0.9) onWatched?.(); }}
          onError={() => setError(true)} onCanPlay={() => setError(false)} onClick={toggle} data-testid="video"
        >
          <source src={video.media.webm} type='video/webm; codecs="vp9, opus"' />
          {/* errors from <source> elements don't reach <video>: the last one failing means nothing could play */}
          <source src={video.media.mp4} type="video/mp4" onError={() => setError(true)} />
        </video>
        {!playing && ready && (
          <button type="button" className="vp-bigplay" onClick={play} aria-label="play" data-testid="vp-bigplay"><Icon name="play" size={34} /></button>
        )}
        {cur && (showEn || showAr) && (
          <div className="vp-subs" data-testid="vp-subs">
            {showEn && <div className="vp-sub-en" dir="ltr" data-testid="sub-en">{cur.en}</div>}
            {showAr && <div className="vp-sub-ar" dir="rtl" data-testid="sub-ar">{cur.ar}</div>}
          </div>
        )}
        {error && <div className="vp-error" data-testid="vp-error">{t('videos.player.error')}</div>}
      </div>

      <div className="vp-controls">
        <button type="button" className="vp-btn" onClick={toggle} aria-label={playing ? 'pause' : 'play'} data-testid="vp-toggle"><Icon name={playing ? 'pause' : 'play'} size={20} /></button>
        <button type="button" className="vp-btn" onClick={() => seek(time - 5)} aria-label="-5s" title="-5s">↺5</button>
        <span className="vp-time" dir="ltr" data-testid="vp-time">{fmtTime(time)} / {fmtTime(duration)}</span>
        <input className="vp-seek" type="range" min={0} max={duration || 1} step={0.1} value={Math.min(time, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))} aria-label="seek" dir="ltr" />
        <button type="button" className="vp-btn" onClick={fullscreen} aria-label="fullscreen">⛶</button>
      </div>

      <div className="vp-options">
        <div className="seg" role="group" aria-label={t('videos.player.speed')}>
          <span className="seg-label">{t('videos.player.speed')}</span>
          {RATES.map((r) => (
            <button key={r} type="button" className={rate === r ? 'on' : ''} onClick={() => setRate(r)} data-testid={`rate-${r}`} dir="ltr">{r}×</button>
          ))}
        </div>
        <label className="toggle"><input type="checkbox" checked={showEn} onChange={(e) => setShowEn(e.target.checked)} data-testid="toggle-en" /> {t('videos.player.subsEn')}</label>
        <label className="toggle"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} data-testid="toggle-ar" /> {t('videos.player.subsAr')}</label>
      </div>

      <div className="transcript" ref={listRef} data-testid="transcript">
        {cues.map((c, i) => (
          <div key={i} data-cue={i} className={`cue ${i === active ? 'active' : ''} ${looping === i ? 'looping' : ''}`} data-testid="cue">
            <button type="button" className="cue-time" onClick={() => { seek(c.start); play(); }} dir="ltr">{fmtTime(c.start)}</button>
            <div className="cue-text">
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
