/** Text-to-speech and speech-recognition helpers built on the browser's Web Speech API. */

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function englishVoices() {
  if (!canSpeak()) return [];
  return window.speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('en'));
}

/**
 * Speak one line. Resolves when finished. A fallback timer resolves even if the browser
 * never fires `onend` (some browsers/devices have no voices).
 * `voice` 0/1 picks a different voice (or pitch) per character.
 */
export function speakLine(text, { rate = 0.9, voice = 0 } = {}) {
  return new Promise((resolve) => {
    const fallbackMs = Math.max(1200, text.length * 85) / rate;
    if (!canSpeak()) { setTimeout(resolve, 300); return; }
    let finished = false;
    const done = () => { if (!finished) { finished = true; clearTimeout(timer); resolve(); } };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = rate;
    const voices = englishVoices();
    if (voices.length) u.voice = voices[voice % voices.length];
    u.pitch = voice % 2 ? 0.8 : 1.1;
    u.onend = done;
    u.onerror = done;
    const timer = setTimeout(done, fallbackMs + 1500);
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Speak a single text, interrupting anything playing. */
export function speak(text, rate = 0.9, voice = 0) {
  stopSpeaking();
  return speakLine(text, { rate, voice });
}

/**
 * Play lines one after another. Returns a cancel function.
 * onLine(index) is called before each line starts; onEnd() after the last.
 */
export function speakSequence(lines, { rate = 0.9, voiceOf = () => 0, onLine, onEnd, startAt = 0 } = {}) {
  let cancelled = false;
  stopSpeaking();
  (async () => {
    for (let i = startAt; i < lines.length; i++) {
      if (cancelled) return;
      onLine?.(i);
      await speakLine(lines[i].en ?? lines[i], { rate, voice: voiceOf(lines[i], i) });
      await new Promise((r) => setTimeout(r, 350));
    }
    if (!cancelled) onEnd?.();
  })();
  return () => { cancelled = true; stopSpeaking(); };
}

// ---------- speech recognition ----------
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const canListen = () => Boolean(Recognition);

/** Listen once for English speech. Resolves with the transcript ('' if nothing heard). */
export function listenOnce() {
  return new Promise((resolve, reject) => {
    if (!Recognition) { reject(new Error('unsupported')); return; }
    const r = new Recognition();
    r.lang = 'en-US';
    r.interimResults = false;
    r.maxAlternatives = 3;
    let text = '';
    r.onresult = (e) => { text = Array.from(e.results[0]).map((a) => a.transcript).join(' | '); };
    r.onerror = (e) => reject(new Error(e.error || 'error'));
    r.onend = () => resolve(text);
    r.start();
  });
}

// ---------- answer matching ----------
const CONTRACTIONS = [
  [/\bi'm\b/g, 'i am'], [/\byou're\b/g, 'you are'], [/\bit's\b/g, 'it is'], [/\bwhat's\b/g, 'what is'],
  [/\bthat's\b/g, 'that is'], [/\bhe's\b/g, 'he is'], [/\bshe's\b/g, 'she is'], [/\blet's\b/g, 'let us'],
  [/\bdon't\b/g, 'do not'], [/\bwhere's\b/g, 'where is'], [/\bthanks\b/g, 'thank you'], [/\bim\b/g, 'i am'],
];
export function normalize(text) {
  let s = ` ${String(text).toLowerCase().replace(/[’`]/g, "'")} `;
  for (const [re, to] of CONTRACTIONS) s = s.replace(re, to);
  return ` ${s.replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

/** True if the learner's answer contains any accepted key phrase (whole words). */
export function matchesReply(answer, accept) {
  const a = normalize(answer);
  if (a.trim().length < 2) return false;
  return accept.some((phrase) => a.includes(normalize(phrase)));
}
