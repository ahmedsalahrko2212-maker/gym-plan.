/**
 * Tutor audio in the desktop program:
 *  - record with MediaRecorder, convert to 16 kHz mono WAV here, send it to the main process (→ Azure STT + pronunciation)
 *  - the tutor speaks with Azure neural TTS (MP3 via the main process, cached on disk) or the Windows voice.
 */
import { bridge, call } from '../lib/api';
import { say, stopSpeaking } from '../lib/audio';

function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Uint8Array(buf);
}
async function toWav16k(blob: Blob): Promise<{ wav: Uint8Array; seconds: number }> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const rendered = await off.startRendering();
  return { wav: encodeWav(rendered.getChannelData(0), 16000), seconds: decoded.duration };
}

/** Click to start, click to stop: the learner is never cut off. Max 55 s (Azure short-audio limit is 60 s). */
export class WavRecorder {
  private stream?: MediaStream; private rec?: MediaRecorder; private ctx?: AudioContext; private raf = 0; private chunks: Blob[] = []; private startedAt = 0;
  constructor(private o: { deviceId?: string; onLevel?: (l: number) => void; onAutoStop?: () => void; maxMs?: number } = {}) {}
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(this.o.deviceId ? { deviceId: { exact: this.o.deviceId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(250);
    this.startedAt = Date.now();
    this.ctx = new AudioContext();
    const an = this.ctx.createAnalyser(); an.fftSize = 512;
    this.ctx.createMediaStreamSource(this.stream).connect(an);
    const data = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(data);
      let peak = 0; for (const x of data) peak = Math.max(peak, Math.abs(x - 128));
      this.o.onLevel?.(Math.min(1, peak / 64));
      if (Date.now() - this.startedAt > (this.o.maxMs ?? 55_000)) { this.o.onAutoStop?.(); return; }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  stop(): Promise<{ wav: Uint8Array; seconds: number }> {
    cancelAnimationFrame(this.raf);
    return new Promise((resolve, reject) => {
      const rec = this.rec!;
      rec.onstop = async () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        await this.ctx?.close().catch(() => {});
        try { resolve(await toWav16k(new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }))); } catch (e) { reject(e); }
      };
      rec.stop();
    });
  }
  cancel() { cancelAnimationFrame(this.raf); try { this.rec?.stop(); } catch { /* ignore */ } this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close().catch(() => {}); }
}

const cache = new Map<string, string>();
const player = new Audio();
export function stopVoice() { stopSpeaking(); player.pause(); }

/** Speak a tutor line: Azure neural voice when configured (falls back to the Windows voice on any error). */
export async function speakTutor(text: string, o: { slow?: boolean; mode: 'azure' | 'local'; rate: number }): Promise<void> {
  stopVoice();
  if (o.mode !== 'azure') return say(text, o.slow ? 0.6 : o.rate, 1);
  const k = `${o.slow ? 1 : 0}|${text}`;
  let url = cache.get(k);
  if (!url) {
    try {
      const mp3 = await call(bridge().tutor.tts(text, Boolean(o.slow)));
      url = URL.createObjectURL(new Blob([mp3 as BlobPart], { type: 'audio/mpeg' }));
      cache.set(k, url);
    } catch { return say(text, o.slow ? 0.6 : o.rate, 1); }
  }
  player.src = url;
  return new Promise((resolve) => { player.onended = () => resolve(); player.onerror = () => resolve(); player.play().catch(() => resolve()); });
}

export const recognize = (wav: Uint8Array, ref?: string) => call(bridge().tutor.recognize(wav, ref));
