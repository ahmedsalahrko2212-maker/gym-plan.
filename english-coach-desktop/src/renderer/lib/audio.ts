/** Local audio: English voices of the OS (Windows SAPI / macOS) and the microphone. */

export function englishVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
}

/** Voices load asynchronously on Windows; wait for them (max ~1.5 s). */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve([]); return; }
    const now = englishVoices();
    if (now.length) { resolve(now); return; }
    const done = () => resolve(englishVoices());
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

/** Prefer a natural US/UK voice when several exist. */
export function bestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const score = (v: SpeechSynthesisVoice) => (/natural|neural|online/i.test(v.name) ? 4 : 0) + (/en-us/i.test(v.lang) ? 2 : /en-gb/i.test(v.lang) ? 1 : 0) + (v.localService ? 1 : 0);
  return [...voices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export function speak(text: string, rate: number, voice: SpeechSynthesisVoice | null): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve(); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? 'en-US';
    if (voice) u.voice = voice;
    u.rate = rate;
    const timer = setTimeout(resolve, Math.max(1500, text.length * 90) / rate + 1500); // some systems never fire onend
    u.onend = () => { clearTimeout(timer); resolve(); };
    u.onerror = () => { clearTimeout(timer); resolve(); };
    window.speechSynthesis.speak(u);
  });
}

export type MicState = 'granted' | 'denied' | 'prompt' | 'unknown';
export async function micPermission(): Promise<MicState> {
  try {
    const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return p.state as MicState;
  } catch { return 'unknown'; }
}

export async function microphones(): Promise<MediaDeviceInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
}

/**
 * Record `seconds` from the chosen microphone, reporting the live level (0-100).
 * Returns the recording (playable blob) and the peak level.
 */
export async function recordTest(deviceId: string, seconds: number, onLevel: (l: number) => void, onTick: (left: number) => void): Promise<{ blob: Blob; peak: number }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let peak = 0;
  let raf = 0;
  const meter = () => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const level = Math.min(100, Math.round(Math.sqrt(sum / buf.length) * 300));
    peak = Math.max(peak, level);
    onLevel(level);
    raf = requestAnimationFrame(meter);
  };
  meter();
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.start();
  for (let left = seconds; left > 0; left--) { onTick(left); await new Promise((r) => setTimeout(r, 1000)); }
  onTick(0);
  rec.stop();
  await stopped;
  cancelAnimationFrame(raf);
  stream.getTracks().forEach((tr) => tr.stop());
  await ctx.close();
  onLevel(0);
  return { blob: new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), peak };
}

// ---------------- phase 2: dialogues, recording, answer checking ----------------
let cachedVoices: SpeechSynthesisVoice[] = [];
loadVoices().then((v) => { cachedVoices = v; });

/** Two different English voices for the two speakers of a dialogue (falls back to one voice with another pitch). */
export function voiceFor(who: number): SpeechSynthesisVoice | null {
  const v = cachedVoices.length ? cachedVoices : englishVoices();
  if (!v.length) return null;
  const sorted = [bestVoice(v)!, ...v.filter((x) => x !== bestVoice(v))];
  return sorted[who % sorted.length];
}

export function stopSpeaking() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }

/** Say one line with the voice of speaker `who` (0/1). */
export function say(text: string, rate = 0.9, who = 0): Promise<void> {
  const voice = voiceFor(who);
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { setTimeout(resolve, 300); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? 'en-US';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = voice && voiceFor(1) === voice && who === 1 ? 0.85 : 1;
    const timer = setTimeout(resolve, Math.max(1200, text.length * 85) / rate + 1500);
    u.onend = () => { clearTimeout(timer); resolve(); };
    u.onerror = () => { clearTimeout(timer); resolve(); };
    window.speechSynthesis.speak(u);
  });
}

/** Play lines one after another; returns a cancel function. */
export function saySequence<T extends { en: string; who?: string }>(lines: T[], o: { rate?: number; startAt?: number; onLine?: (i: number) => void; onEnd?: () => void }): () => void {
  let cancelled = false;
  stopSpeaking();
  (async () => {
    for (let i = o.startAt ?? 0; i < lines.length; i++) {
      if (cancelled) return;
      o.onLine?.(i);
      await say(lines[i].en, o.rate ?? 0.9, lines[i].who === 'B' ? 1 : 0);
      await new Promise((r) => setTimeout(r, 300));
    }
    if (!cancelled) o.onEnd?.();
  })();
  return () => { cancelled = true; stopSpeaking(); };
}

/** Microphone recorder with a live level and the peak level of the take. */
export class Recorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private ctx: AudioContext | null = null;
  private raf = 0;
  private chunks: Blob[] = [];
  peak = 0;
  async start(deviceId: string, onLevel: (l: number) => void) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
    this.ctx = new AudioContext();
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const meter = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const l = Math.min(100, Math.round(Math.sqrt(sum / buf.length) * 300));
      this.peak = Math.max(this.peak, l);
      onLevel(l);
      this.raf = requestAnimationFrame(meter);
    };
    meter();
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start();
  }
  async stop(): Promise<{ url: string; peak: number }> {
    const rec = this.rec!;
    const done = new Promise<void>((r) => { rec.onstop = () => r(); });
    rec.stop();
    await done;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close();
    return { url: URL.createObjectURL(new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' })), peak: this.peak };
  }
}

// ---------- answer matching (typed replies in the conversation) ----------
const CONTRACTIONS: [RegExp, string][] = [
  [/\bi'm\b/g, 'i am'], [/\byou're\b/g, 'you are'], [/\bit's\b/g, 'it is'], [/\bwhat's\b/g, 'what is'],
  [/\bthat's\b/g, 'that is'], [/\bhe's\b/g, 'he is'], [/\bshe's\b/g, 'she is'], [/\blet's\b/g, 'let us'],
  [/\bdon't\b/g, 'do not'], [/\bwhere's\b/g, 'where is'], [/\bthanks\b/g, 'thank you'], [/\bim\b/g, 'i am'],
];
export function normalize(text: string): string {
  let s = ` ${String(text).toLowerCase().replace(/[’`]/g, "'")} `;
  for (const [re, to] of CONTRACTIONS) s = s.replace(re, to);
  return ` ${s.replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}
/** True if the answer contains any accepted key phrase (whole words). */
export function matchesReply(answer: string, accept: string[]): boolean {
  const a = normalize(answer);
  if (a.trim().length < 2) return false;
  return accept.some((phrase) => a.includes(normalize(phrase)));
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
