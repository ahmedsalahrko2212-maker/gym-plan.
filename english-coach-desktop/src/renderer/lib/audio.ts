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
