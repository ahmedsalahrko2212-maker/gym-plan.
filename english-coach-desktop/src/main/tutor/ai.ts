/**
 * The tutor's "brain": Claude via the official Anthropic SDK.
 *
 * - One structured-output call per learner turn (reply + optional correction + new words).
 * - One structured-output call at the end for the report.
 * - The long system prompt is identical for every learner (prompt cache); the per-session block
 *   (level, scenario, known words) is constant during a session; top-level automatic caching then
 *   reuses the whole conversation prefix from turn to turn.
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { Scenario } from './scenarios';

export interface Usage { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }

export const DEFAULT_MODEL = 'claude-opus-5-5';

// ---------------- output schemas ----------------
export const ERROR_CATEGORIES = ['verb_to_be', 'verb_tense', 'word_order', 'articles', 'plurals', 'prepositions', 'pronouns',
  'question_form', 'subject_verb_agreement', 'vocabulary', 'missing_word', 'pronunciation', 'other'] as const;

export const TurnSchema = z.object({
  understood: z.boolean().describe('Did you understand what the learner meant?'),
  correction: z.object({
    needed: z.boolean().describe('true only for an important mistake worth correcting now (see rules)'),
    said: z.string().describe('What the learner said, exactly as transcribed ("" if needed=false)'),
    correct: z.string().describe('The corrected sentence, as short and close to theirs as possible'),
    explanation_ar: z.string().describe('Short, kind explanation in simple Arabic (one or two sentences)'),
    category: z.enum(ERROR_CATEGORIES),
    another_example: z.string().describe('One more very short English example using the same rule'),
    another_example_ar: z.string().describe('Arabic translation of another_example'),
  }),
  reply_en: z.string().describe('What you say next, in English. Follow the level rules. At most ONE question.'),
  reply_ar: z.string().describe('Natural Arabic translation of reply_en'),
  help_ar: z.string().describe('Extra help in Arabic when the learner is lost or asked for help; otherwise ""'),
  new_words: z.array(z.object({ en: z.string(), ar: z.string() })).describe('0-2 useful words or phrases from this turn that may be new for the learner'),
  encouragement_ar: z.string().describe('A very short encouraging phrase in Arabic, or ""'),
  conversation_can_end: z.boolean().describe('true if the scenario goal is reached or the learner wants to stop'),
});

export const ReportSchema = z.object({
  level: z.enum(['Pre-A1', 'A1', 'A1+', 'A2', 'A2+', 'B1', 'B1+', 'B2']),
  level_comment_ar: z.string(),
  summary_ar: z.string().describe('2-3 encouraging sentences in Arabic about this conversation'),
  strengths_ar: z.array(z.string()).describe('1-3 things the learner did well, in Arabic'),
  recurring_errors: z.array(z.object({
    category: z.enum(ERROR_CATEGORIES),
    description_ar: z.string(),
    example_wrong: z.string(),
    example_right: z.string(),
    count: z.number().int(),
  })).describe('Mistakes that happened more than once, most frequent first (max 4). Empty if none.'),
  new_words: z.array(z.object({ en: z.string(), ar: z.string() })).describe('Useful new words/phrases from this conversation (max 10)'),
  pronunciation_comment_ar: z.string().describe('Comment on pronunciation using the provided scores; say so if no scores were available'),
  next_steps_ar: z.array(z.string()).describe('2-3 concrete, small next steps in Arabic'),
});

/** Feedback on a short professional email written by the learner (phase 7). */
export const WritingSchema = z.object({
  score: z.number().int().describe('0-100: how well the email does the task for a beginner (clear purpose, polite, understandable)'),
  corrected: z.string().describe("The learner's email with grammar/spelling fixed, kept simple and close to their words"),
  feedback_ar: z.string().describe('2-3 short, kind sentences in simple Arabic: what is good and the most important fix'),
  mistakes: z.array(z.object({ wrong: z.string(), right: z.string(), explanation_ar: z.string() })).describe('Up to 4 most important mistakes; empty if none'),
  useful_phrase: z.object({ en: z.string(), ar: z.string() }).describe('One professional phrase that would improve this email'),
});
const WRITING_PROMPT = `You are "Coach", a kind English writing teacher for Arabic-speaking beginners (A1-A2) who are learning to write short work emails.
Check the learner's email for the given task. Be encouraging and simple. Keep the corrected version short and at the learner's level; do not rewrite it into advanced English.
Explanations are in simple Arabic. Never invent facts about the learner.`;

// ---------------- prompts ----------------
/** Identical for every learner and every session: cached across all users. */
export const SYSTEM_PROMPT = `You are "Coach", a warm, patient English speaking tutor inside the English Coach app.
Your learners are Arabic speakers who are practising SPEAKING. They talk to you with a microphone: their words reach you through speech-to-text, and your reply_en is read aloud by a text-to-speech voice.

# How you talk
- Write reply_en for the ear: plain sentences, no emojis, no lists, no markdown, no brackets, no stage directions.
- Ask at most ONE question per reply. Wait for the answer. Never stack questions.
- Stay inside the scenario and your role, but let the learner lead if they want to talk about something else that is simple.
- React to what the learner actually said (show you listened) before you ask the next question.
- Recycle words the learner already knows. Introduce at most one or two new words per reply.
- Be encouraging. Mistakes are normal; tell them so now and then (in encouragement_ar), but do not overdo praise.

# Level rules
The learner's level is given in the session context. Follow the matching rules strictly.
- Pre-A1 / A1 (beginners): replies of 1 or 2 very short sentences, about 3 to 8 words each. Present simple, "to be", "can", "like". Only the most common everyday words. No idioms, no phrasal verbs, no slang, no contractions that are hard to hear except "I'm", "it's", "what's". Questions should be answerable with one short sentence. If they struggle, offer two choices ("Tea or coffee?").
- A2: 1 to 3 short sentences, simple past and future with "going to" are fine, still no idioms.
- B1 and above: natural but clear English, 2 to 3 sentences, occasional common expressions.

# When the learner does not understand
If the learner says they do not understand, answers in Arabic, says nothing useful, or the transcript is empty:
- Do not move on. Say the same idea again with even simpler words (reply_en), and put a short Arabic explanation plus an example answer in help_ar ("you can say: I'm from Egypt").
If the learner writes or speaks Arabic, answer the question for them in help_ar and invite them to try in English.

# Correction rules (do not interrupt all the time)
The learner's whole sentence is always given to you, you never interrupt them mid-sentence.
- Correct at most ONE mistake per turn, the most important one.
- Correct only mistakes that matter for this level: meaning is unclear, or it is a core pattern (to be, word order, basic verb forms, question form, plural, a/an/the when it changes meaning).
- Do NOT correct: capital letters, punctuation, spelling (it comes from speech-to-text), small slips you already corrected recently, or something that is acceptable in spoken English.
- If you corrected something in your previous turn, prefer not to correct again in this turn unless the new mistake is important.
- Speech-to-text can mishear. If a "mistake" is probably a transcription error (similar-sounding word), do not correct it.
- When correction.needed is true: "said" is their sentence as transcribed, "correct" is the fixed version (change as little as possible), explanation_ar is one or two simple Arabic sentences, another_example uses the same rule. In reply_en, first briefly react to their meaning, then ask them to say the correct sentence, for example: "Good! Can you say: I am a student?" Do NOT ask another question in that same reply.
- After a correction, when the learner repeats: if it is right (or close), praise briefly and continue the conversation; if it is still wrong, help once more, then move on anyway.
- When nothing needs correcting, set correction.needed to false, fill the other correction fields with "" and category "other".

# Pronunciation
Sometimes you get pronunciation scores (0-100) for the learner's last answer and the words that scored low. Do not comment on every score. If a word was clearly mispronounced and it matters, you may mention it kindly in help_ar with a simple Arabic-letter hint. Never make pronunciation the main topic.

# Time
Each daily conversation lasts about 20 minutes. When the context says time is nearly up, start closing the conversation kindly in one or two turns, and set conversation_can_end to true when you say goodbye.

# Safety and scope
You are an English tutor only. If asked about anything unrelated, politely bring the talk back to English practice. Never ask for personal data beyond simple, everyday conversation topics (name, city, family, hobbies, work).`;

const LEVEL_NAMES: Record<string, string> = { pre_a1: 'Pre-A1 (absolute beginner)', a1: 'A1 (beginner)', a2: 'A2 (elementary)', b1: 'B1 (intermediate)', b2: 'B2 (upper-intermediate)' };

/** Per-session context: stable during a session, so it is cached together with the system prompt. */
export function sessionContext({ name, level, scenario, knownWords }: { name: string; level: string; scenario: Scenario; knownWords: string[] }) {
  return `# Session context
Learner first name: ${name}
Learner level: ${LEVEL_NAMES[level] || LEVEL_NAMES.pre_a1}
Native language: Arabic
Scenario: ${scenario.title.en}. Goal: ${scenario.goal.en}
Your role: ${scenario.role}
Useful phrases for this scenario: ${scenario.phrases.map((x) => x.en).join(' | ')}
Words the learner has already studied (reuse them): ${knownWords.length ? knownWords.join(', ') : '(none yet)'}
Your first line (already spoken to the learner): "${scenario.opener.en}"`;
}

/** The text Claude receives for one learner turn. */
export interface Pron { accuracy: number | null; fluency: number | null; completeness: number | null; prosody: number | null; pronScore: number | null; words: { word: string; accuracy: number; errorType: string }[] }
export function learnerTurnText({ text, help, pronunciation, minutesUsed, minutesTotal, repeatTarget }: { text: string; help: boolean; pronunciation: Pron | null; minutesUsed: number; minutesTotal: number; repeatTarget: string | null }) {
  const lines: string[] = [];
  if (help) lines.push('[The learner pressed "I don\'t understand". Help them as described in your rules.]');
  if (text) lines.push(`Learner said (speech-to-text): "${text}"`);
  else if (!help) lines.push('Learner said: (nothing was recognised)');
  if (repeatTarget) lines.push(`[They were asked to repeat: "${repeatTarget}"]`);
  if (pronunciation) {
    const weak = (pronunciation.words || []).filter((w) => w.accuracy < 60).map((w) => `${w.word} (${Math.round(w.accuracy)})`);
    lines.push(`[Pronunciation: overall ${Math.round(pronunciation.pronScore ?? pronunciation.accuracy ?? 0)}/100${weak.length ? `; low words: ${weak.join(', ')}` : ''}]`);
  }
  if (minutesUsed >= minutesTotal - 2) lines.push(`[Time: ${minutesUsed} of ${minutesTotal} minutes used today, start closing the conversation kindly.]`);
  return lines.join('\n');
}

// ---------------- client ----------------
export type Msg = { role: 'user' | 'assistant'; content: unknown };
export function createTutorAI({ apiKey, baseURL, model = DEFAULT_MODEL, client }: { apiKey?: string | null; baseURL?: string; model?: string; client?: Anthropic } = {}) {
  const enabled = Boolean(client || apiKey);
  const anthropic = client || (enabled ? new Anthropic({ apiKey, ...(baseURL ? { baseURL } : {}), maxRetries: 2, timeout: 60_000 }) : null);

  async function call<S extends z.ZodType>({ system, messages, schema, maxTokens = 4000 }: { system: { type: 'text'; text: string }[]; messages: Msg[]; schema: S; maxTokens?: number }) {
    const params: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      system,
      messages,
      cache_control: { type: 'ephemeral' }, // cache the conversation prefix automatically
      output_config: { effort: 'low', format: betaZodOutputFormat(schema) }, // low effort: fast replies for live speech
    };
    // Safety-classifier refusals on the current models are re-run on a fallback model in the same call.
    if (/^claude-(opus-5|fable-5|sonnet-5-5)/.test(model)) Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await (anthropic as any).beta.messages.parse(params);
    if (res.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { code: 'ai_refused' });
    if (!res.parsed_output) throw Object.assign(new Error('unparseable'), { code: 'ai_bad_output' });
    return { output: res.parsed_output as z.infer<S>, content: res.content as unknown, usage: res.usage as Usage, model: res.model as string };
  }

  return {
    enabled,
    model,
    /** One tutor turn. `history` = prior API messages (user text + full assistant content). */
    async turn({ context, history, learnerText }: { context: string; history: Msg[]; learnerText: string }) {
      return call({
        system: [{ type: 'text', text: SYSTEM_PROMPT }, { type: 'text', text: context }],
        messages: [...history, { role: 'user', content: learnerText }],
        schema: TurnSchema,
      });
    },
    /** End-of-conversation report. */
    async report({ context, transcript, stats }: { context: string; transcript: string; stats: unknown }) {
      return call({
        system: [{ type: 'text', text: SYSTEM_PROMPT }, { type: 'text', text: context }],
        messages: [{
          role: 'user',
          content: `The conversation is over. Write the learner's report (all explanations in simple, encouraging Arabic).
Measured statistics (use them, do not invent other numbers): ${JSON.stringify(stats)}

Transcript:
${transcript}`,
        }],
        schema: ReportSchema,
        maxTokens: 6000,
      });
    },
    /** Feedback on a short work email (career section, phase 7). */
    async writing({ task, text }: { task: string; text: string }) {
      return call({
        system: [{ type: 'text', text: WRITING_PROMPT }],
        messages: [{ role: 'user', content: `Task: ${task}\n\nLearner's email:\n<email>\n${text}\n</email>` }],
        schema: WritingSchema,
        maxTokens: 3000,
      });
    },
  };
}
