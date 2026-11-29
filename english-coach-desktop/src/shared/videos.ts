/** Video listening types shared by the main process and the UI (phase 4). */
export type Bi = { ar: string; en: string };
export type VideoLevel = 'beginner' | 'elementary' | 'intermediate' | 'advanced';
export interface Cue { start: number; end: number; en: string; ar: string; who?: string }
export interface Keyword { en: string; ar: string; ipa?: string }
export interface VideoProgress { watched: boolean; attempts: number; bestScore: number | null; lastScore: number | null; quizTotal: number | null; completed: boolean }
export interface VideoSummary { id: string; level: VideoLevel; title: Bi; topic: Bi; duration: number; poster: string; cueCount: number; questionCount: number; progress: VideoProgress }
export interface VideoLibrary {
  recommendedLevel: VideoLevel;
  levels: { id: VideoLevel; cefr: string; title: Bi; description: Bi; total: number; completed: number }[];
  videos: VideoSummary[];
}
export interface VideoDetail {
  id: string; level: VideoLevel; topic: Bi; title: Bi; summary: Bi; duration: number; cues: Cue[];
  keywords: (Keyword & { wordId: string | null; inNotebook: boolean })[];
  questions: { prompt: Bi; options: string[]; cue: number }[];
  media: { webm: string; mp4: string; poster: string; width: number; height: number };
  source: { title: string; pageUrl: string; license: string; licenseUrl: string; author: string };
}
export interface VideoQuizResult { score: number; total: number; answers: number[]; correct: number[]; cues: number[] }
