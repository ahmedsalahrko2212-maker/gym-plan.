/** AI voice tutor types shared by the main process and the UI (phase 5). */
export type Bi = { ar: string; en: string };
export interface PronScores { accuracy: number | null; fluency: number | null; completeness: number | null; prosody: number | null; pronScore: number | null; words: { word: string; accuracy: number; errorType: string }[] }
export interface Correction { needed: boolean; said: string; correct: string; explanation_ar: string; category: string; another_example: string; another_example_ar: string }
export interface TutorTurn {
  idx: number; role: 'tutor' | 'learner'; en: string; ar: string; helpAr: string; correction: Correction | null; pronunciation: PronScores | null;
  newWords: { en: string; ar: string }[]; flags: { opener?: boolean; help?: boolean; wasRepeat?: boolean; understood?: boolean; encouragementAr?: string; canEnd?: boolean };
}
export interface TutorStats {
  minutes: number; utterances: number; sentences: number; wordsSpoken: number; uniqueWords: number; corrections: number;
  correctionsByCategory: Record<string, number>; helpRequests: number;
  pronunciation: { scoredAnswers: number; pronScore: number | null; accuracy: number | null; fluency: number | null; weakWords: { word: string; accuracy: number }[] } | null;
  newWords: { en: string; ar: string }[];
}
export interface TutorReportDto {
  stats: TutorStats;
  ai: { level: string; level_comment_ar: string; summary_ar: string; strengths_ar: string[]; recurring_errors: { category: string; description_ar: string; example_wrong: string; example_right: string; count: number }[];
    new_words: { en: string; ar: string }[]; pronunciation_comment_ar: string; next_steps_ar: string[] } | null;
  aiError: string | null;
  words: { en: string; ar: string; wordId: string | null }[];
}
export interface TutorUsage { input: number; output: number; cacheRead: number; cacheWrite: number; calls: number; model: string; estimatedUsd?: number }
export interface TutorSession {
  id: number; scenario: { id: string; icon: string; title: Bi; goal: Bi; phrases: { en: string; ar: string }[] }; status: 'active' | 'ended';
  studyDate: string; startedAt: number; endedAt: number | null; durationMs: number; level: string; report: TutorReportDto | null; usage: TutorUsage | null; turns: TutorTurn[];
}
export interface TutorStatus {
  ai: boolean; model: string; speech: 'azure' | 'local'; minutesToday: number; minutesGoal: number;
  scenarios: { id: string; icon: string; title: Bi; goal: Bi; group: 'daily' | 'work'; practiced: number }[];
  history: { id: number; scenario: string; status: string; studyDate: string; durationMs: number; level: string | null; sentences: number | null }[];
}
export type Minutes = { minutesToday: number; minutesGoal: number };
export type TutorModel = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5';
export const TUTOR_MODELS: TutorModel[] = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
