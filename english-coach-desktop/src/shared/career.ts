/** Phase 7 — professional English (career section) and the smart coach, shared by the main process and the UI. */
import type { Bi, Cast, Line } from './course';

export interface Phrase { en: string; ar: string; use: Bi }
export interface CareerProgress { attempts: number; lastScore: number | null; bestScore: number | null; total: number; completed: boolean; lastDate: string | null }
export interface CareerQuizItem { idx: number; kind: 'phrase' | 'dialogue'; prompt: Partial<Bi>; audio?: string; options: string[] }
export type WordState = { status: 'learning' | 'mastered' | 'forgotten' | 'due'; dueToday: boolean } | null;
export interface CareerOverview {
  current: string; ai: boolean; speech: 'azure' | 'local';
  tracks: { id: string; icon: string; title: Bi; description: Bi; wordsTotal: number; wordsSaved: number; quiz: CareerProgress }[];
  units: { id: string; icon: string; title: Bi; goal: Bi; quiz: CareerProgress; roleplay: { scenario: string; practiced: number } | null; writing: { done: number; total: number } | null }[];
  summary: CareerSummary;
}
export interface CareerSummary {
  track: { id: string; icon: string; title: Bi }; unitsDone: number; unitsTotal: number; trackWordsSaved: number; trackWordsTotal: number; trackQuizDone: boolean;
  next: { id: string; icon: string; title: Bi } | null;
}
export interface TrackWord { id: string; en: string; ar: string; ipa: string; say: string; pos: string; example: string; exampleAr: string; situation: Bi; state: WordState }
export interface TrackDetail {
  track: { id: string; icon: string; title: Bi; description: Bi; terms: Phrase[]; dialogue: { title?: Bi; cast: Cast; lines: Line[] }; words: TrackWord[] };
  current: string; quiz: CareerQuizItem[]; progress: CareerProgress; speech: 'azure' | 'local';
}
export interface WritingCheck { id: 'greeting' | 'closing' | 'polite' | 'keywords' | 'length' | 'capitals'; ok: boolean; missing?: string[]; words?: number }
export interface WritingAI { score: number; corrected: string; feedbackAr: string; mistakes: { wrong: string; right: string; explanationAr: string }[]; usefulPhrase: { en: string; ar: string } | null }
export interface Writing { id: number; taskId: string; text: string; checks: WritingCheck[]; ai: WritingAI | null; score: number; date: string }
export interface UnitDetail {
  unit: {
    id: string; icon: string; title: Bi; goal: Bi; phrases: Phrase[]; dialogue: { title?: Bi; cast: Cast; lines: Line[] };
    roleplay: { scenario: string; title: Bi; goal: Bi } | null;
    writingTasks: { id: string; prompt: Bi; keywords: string[]; done: boolean }[] | null;
  };
  quiz: CareerQuizItem[]; progress: CareerProgress; writings: Writing[]; ai: boolean; speech: 'azure' | 'local';
}
export interface CareerQuizResult { score: number; correct: number; total: number; passed: boolean; answers: number[]; progress: CareerProgress }

// ---------- smart coach ----------
export type CoachSkill = 'listening' | 'conversation' | 'memory';
export interface CoachSkillState { score: number | null; status: 'weak' | 'ok' | 'strong' | 'unknown'; evidence: number; minutes7?: number; retention?: number | null; forgotten?: number; due?: number }
export interface CoachPlanItem {
  id: string; kind: 'lesson' | 'review' | 'listening' | 'voice' | 'exam_review' | 'exam' | 'career'; minutes: number; link: string; reason: string;
  count?: number; video?: { id: string; title: Bi; level: string }; unit?: { id: string; icon: string; title: Bi };
}
export interface CoachDto {
  skills: Record<CoachSkill, CoachSkillState>; performance: number | null;
  difficulty: { index: number; level: string; tutorLevel: string; changedNow: 'up' | 'down' | null; nextStepDate: string };
  wordsCap: number | null; plan: CoachPlanItem[]; totalMinutes: number;
  history: { date: string; difficulty: number; change: 'start' | 'up' | 'down'; performance?: number | null }[];
}
