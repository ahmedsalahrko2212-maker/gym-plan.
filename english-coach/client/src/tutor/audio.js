/**
 * Microphone + voice for the AI tutor.
 *  - Azure mode: record with MediaRecorder, convert to 16 kHz mono WAV in the browser, send to /api/speech/recognize.
 *  - Browser mode (no Azure key): the browser's own SpeechRecognition.
 *  - Tutor voice: Azure neural MP3 from /api/speech/tts, or the browser's speechSynthesis.
 */
import { speak as browserSpeak, stopSpeaking } from '../speech.js';

export const micSupported = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== 'undefined';
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const browserRecognitionSupported = () => Boolean(Recognition);

// ---------------- WAV encoding ----------------
function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function toWav16k(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close?.();
  const frames = Math.ceil(decoded.duration * 16000);
  const off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, frames, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return { wav: encodeWav(rendered.getChannelData(0), 16000), seconds: decoded.duration };
}

// ---------------- recorder ----------------
/** Tap to start, tap to stop: the learner is never cut off mid-sentence. Max 55 s (Azure short-audio limit is 60 s). */
export class Recorder {
  constructor({ onLevel, maxMs = 55_000, onAutoStop } = {}) { Object.assign(this, { onLevel, maxMs, onAutoStop }); }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(250);
    this.startedAt = Date.now();
    // input level meter
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    const an = this.ctx.createAnalyser();
    an.fftSize = 512;
    this.ctx.createMediaStreamSource(this.stream).connect(an);
    const data = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(data);
      let peak = 0;
      for (const x of data) peak = Math.max(peak, Math.abs(x - 128));
      this.onLevel?.(Math.min(1, peak / 64));
      if (Date.now() - this.startedAt > this.maxMs) { this.onAutoStop?.(); return; }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  /** Resolves with { wav, seconds } (16 kHz mono WAV). */
  stop() {
    cancelAnimationFrame(this.raf);
    return new Promise((resolve, reject) => {
      this.rec.onstop = async () => {
        this.stream.getTracks().forEach((t) => t.stop());
        this.ctx?.close?.();
        try { resolve(await toWav16k(new Blob(this.chunks, { type: this.rec.mimeType || 'audio/webm' }))); } catch (e) { reject(e); }
      };
      this.rec.stop();
    });
  }

  cancel() {
    cancelAnimationFrame(this.raf);
    try { this.rec?.stop(); } catch { /* ignore */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close?.();
  }
}

/** Browser speech recognition that keeps listening until stop() (no Azure key). */
export class BrowserListener {
  start() {
    this.final = '';
    this.r = new Recognition();
    this.r.lang = 'en-US';
    this.r.continuous = true;
    this.r.interimResults = false;
    this.r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) this.final += ` ${e.results[i][0].transcript}`; };
    this.done = new Promise((resolve) => { this.r.onend = () => resolve(this.final.trim()); this.r.onerror = () => resolve(this.final.trim()); });
    this.r.start();
  }
  async stop() { this.r.stop(); return this.done; }
  cancel() { try { this.r?.abort(); } catch { /* ignore */ } }
}

// ---------------- tutor voice ----------------
const audioCache = new Map();
let player = null;
/** iOS/Safari only allow sound after a tap: call this from the mic button's click handler. */
export function unlockAudio() {
  if (player) return;
  player = new Audio();
  player.src = URL.createObjectURL(encodeWav(new Float32Array(1600), 16000)); // 0.1 s of silence
  player.play().catch(() => {});
}

export function stopVoice() {
  stopSpeaking();
  if (player) { player.pause(); }
}

/** Speak a tutor line. Resolves when finished (or immediately if playback is blocked). */
export async function speakTutor(text, { slow = false, mode = 'browser' } = {}) {
  stopVoice();
  if (mode !== 'azure') return browserSpeak(text, slow ? 0.6 : 0.85, 1);
  const k = `${slow ? 1 : 0}|${text}`;
  let url = audioCache.get(k);
  if (!url) {
    const res = await fetch(`/api/speech/tts?text=${encodeURIComponent(text)}&slow=${slow ? 1 : 0}`, { credentials: 'same-origin' });
    if (!res.ok) return browserSpeak(text, slow ? 0.6 : 0.85, 1); // fall back to the browser voice
    url = URL.createObjectURL(await res.blob());
    audioCache.set(k, url);
  }
  if (!player) player = new Audio();
  player.src = url;
  return new Promise((resolve) => {
    player.onended = resolve;
    player.onerror = resolve;
    player.play().catch(resolve);
  });
}

/** Send a recorded WAV to Azure (through our server). `ref` = sentence to score against. */
export async function recognizeWav(wav, ref) {
  const res = await fetch(`/api/speech/recognize${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`, {
    method: 'POST', body: wav, headers: { 'content-type': 'audio/wav' }, credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'speech_failed'), { code: data.error || 'speech_failed' });
  return data;
}
