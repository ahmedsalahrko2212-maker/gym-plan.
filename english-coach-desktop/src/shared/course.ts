/** Daily-lesson content and state shared by the main process and the UI (phase 2). */
export type Bi = { ar: string; en: string };
export type ActivityKey = 'listening' | 'vocabulary' | 'video' | 'conversation' | 'review' | 'quiz';
export interface Cast { [who: string]: { name: string; emoji: string } }
export interface Line { who: string; en: string; ar: string }
export interface Word { en: string; ar: string; say: string; example: string; exampleAr: string }
export interface Mcq { options: string[]; answer: number }
export interface QuizItem extends Mcq { type: 'choice' | 'listen'; prompt: Bi; text?: string | null; audio?: string }
export interface Turn { coach: string; coachAr: string; reply: string; replyAr: string; accept: string[] }
export interface ReviewItem extends Mcq { en: string; say: string; fromEarlierDay: boolean }
export interface Day {
  day: number; title: Bi; goal: Bi; grammarTip: Bi;
  listening: { cast: Cast; context: Bi; lines: Line[]; questions: (Mcq & { prompt: Bi })[] };
  vocabulary: Word[];
  video: { title: Bi; cast: Cast; scenes: Line[]; translate: (Mcq & { en: string })[] };
  conversation: { scenario: Bi; turns: Turn[]; repeat: string[] };
  quiz: QuizItem[];
}
/** What the UI receives: quiz answers removed (graded in the main process). */
export type PublicDay = Omit<Day, 'quiz'> & { quiz: Omit<QuizItem, 'answer'>[]; review: { items: ReviewItem[] } };
export interface ActivityDef { key: ActivityKey; minutes: number; title: Bi; icon: string }

export type DayStatus = 'completed' | 'in_progress' | 'available' | 'tomorrow' | 'locked';
export interface ActivityState {
  key: ActivityKey; title: Bi; icon: string; minutes: number; requiredMs: number; elapsedMs: number; remainingMs: number;
  running: boolean; started: boolean; taskDone: boolean; done: boolean; result: Record<string, unknown> | null;
}
export interface LessonState {
  day: number; status: DayStatus; now: number; activities: ActivityState[]; currentKey: ActivityKey | null;
  allDone: boolean; percent: number; remainingMs: number; totalMs: number;
}
export interface CourseOverview {
  courseDays: number; completedDays: number; finished: boolean; currentDay: number | null;
  days: { day: number; title: Bi; goal: Bi; status: DayStatus; percent: number }[];
  activities: { key: ActivityKey; title: Bi; minutes: number }[];
}
export type Drafts = Partial<Record<ActivityKey, Record<string, unknown>>>;
