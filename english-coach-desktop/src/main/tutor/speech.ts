/**
 * Azure AI Speech (REST):
 *  - Speech-to-text for short audio (≤ 60 s) with Pronunciation Assessment.
 *  - Neural text-to-speech (MP3), cached on disk so the same sentence is never paid for twice.
 * Without an Azure key the program uses the Windows voices and typed replies.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const UA = 'EnglishCoachDesktop/1.0';

export class SpeechError extends Error { constructor(public code: string, public status?: number) { super(code); } }
type AzureItem = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function createSpeech({
  key, region = 'eastus', voice = 'en-US-JennyNeural', sttUrl, ttsUrl, cacheDir, fetchImpl = fetch,
}: { key?: string | null; region?: string; voice?: string; sttUrl?: string; ttsUrl?: string; cacheDir?: string; fetchImpl?: typeof fetch } = {}) {
  sttUrl ??= `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1`;
  ttsUrl ??= `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const enabled = Boolean(key);
  if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });

  /** Accepts both documented shapes: scores on the NBest item, or nested under PronunciationAssessment. */
  function readScores(item: AzureItem) {
    const pa = item.PronunciationAssessment || item;
    const num = (v: unknown) => (typeof v === 'number' ? Math.round(v * 10) / 10 : null);
    const words = (item.Words || []).map((w: AzureItem) => {
      const wa = w.PronunciationAssessment || w;
      return { word: w.Word, accuracy: num(wa.AccuracyScore), errorType: wa.ErrorType || 'None' };
    });
    const out = { accuracy: num(pa.AccuracyScore), fluency: num(pa.FluencyScore), completeness: num(pa.CompletenessScore), prosody: num(pa.ProsodyScore), pronScore: num(pa.PronScore), words };
    return out.accuracy === null && out.pronScore === null ? null : out;
  }

  async function recognizeOnce(wav: Buffer, referenceText?: string): Promise<AzureItem> {
    const assessment = { ReferenceText: referenceText ?? '', GradingSystem: 'HundredMark', Granularity: 'Word', Dimension: 'Comprehensive', EnableMiscue: Boolean(referenceText) };
    const res = await fetchImpl(`${sttUrl}?language=en-US&format=detailed`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key ?? '',
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        Accept: 'application/json',
        'Pronunciation-Assessment': Buffer.from(JSON.stringify(assessment)).toString('base64'),
        'User-Agent': UA,
      },
      body: new Uint8Array(wav),
    });
    if (!res.ok) throw new SpeechError(res.status === 401 || res.status === 403 ? 'speech_auth' : 'speech_failed', res.status);
    return (await res.json()) as AzureItem;
  }

  return {
    enabled,
    voice,
    /**
     * Recognise a 16 kHz mono WAV. With `referenceText` (repeat a sentence) Azure scores against that text;
     * without it, the learner's free speech is first recognised, then scored against what was recognised.
     */
    async recognize(wav: Buffer, { referenceText }: { referenceText?: string } = {}) {
      let data = await recognizeOnce(wav, referenceText);
      if (data.RecognitionStatus !== 'Success') return { text: '', status: data.RecognitionStatus, pronunciation: null };
      const best = (data.NBest || [])[0] || {};
      const text = data.DisplayText || best.Display || '';
      let pronunciation = readScores(best);
      if (!pronunciation && !referenceText && text) {
        // Some deployments only score scripted audio: score again against the recognised text.
        data = await recognizeOnce(wav, best.Lexical || text);
        pronunciation = readScores((data.NBest || [])[0] || {});
      }
      return { text, status: 'Success', confidence: best.Confidence ?? null, pronunciation };
    },

    /** MP3 bytes for the given English text. `slow` lowers the speaking rate. */
    async tts(text: string, { slow = false }: { slow?: boolean } = {}) {
      const rate = slow ? '-35%' : '-5%';
      const id = crypto.createHash('sha1').update(`${voice}|${rate}|${text}`).digest('hex');
      const file = cacheDir && path.join(cacheDir, `${id}.mp3`);
      if (file && fs.existsSync(file)) return { audio: fs.readFileSync(file), cached: true };
      const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
      const ssml = `<speak version="1.0" xml:lang="en-US"><voice name="${voice}"><prosody rate="${rate}">${esc(text)}</prosody></voice></speak>`;
      const res = await fetchImpl(ttsUrl, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key ?? '',
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': UA,
        },
        body: ssml,
      });
      if (!res.ok) throw new SpeechError(res.status === 401 || res.status === 403 ? 'speech_auth' : 'speech_failed', res.status);
      const audio = Buffer.from(await res.arrayBuffer());
      if (file) fs.writeFileSync(file, audio);
      return { audio, cached: false };
    },
  };
}
