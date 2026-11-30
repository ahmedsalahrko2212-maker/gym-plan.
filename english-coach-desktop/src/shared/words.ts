/** Vocabulary types shared by the main process and the UI (phase 3). */
export type Bi = { ar: string; en: string };
export interface WordDto {
  id: string; en: string; ar: string; ipa: string; say: string; pos: string; posLabel: Bi; topic: string;
  example: string; exampleAr: string; situation: Bi;
}
export interface CardState {
  status: 'forgotten' | 'mastered' | 'due' | 'learning'; favorite: boolean; source: string; addedDate: string; dueDate: string;
  intervalDays: number; reps: number; lapses: number; ease: number; correct: number; wrong: number;
  lastResult: number | null; lastReviewed: string | null; dueToday: boolean;
}
export interface Card extends WordDto { state: CardState }
export interface Topic { id: string; icon: string; title: Bi }
export type QuestionType = 'meaning' | 'listen' | 'reverse' | 'gap';
export interface Question {
  qid: string; type: QuestionType; wordId: string; options: string[];
  word?: string; ipa?: string; audio?: string; ar?: string; sentence?: string | null; hint?: string;
}
export interface SetResult { score: number; total: number; correct: number[]; answers: number[]; perWord: { id: string; en: string; ar: string; correct: boolean }[] }
export interface SetDto { id: number; setNo: number; status: 'learning' | 'completed'; createdDate: string; completedDate: string | null; words: WordDto[]; result: SetResult | null; topic: Topic }
export interface VocabSummary {
  learned: number; mastered: number; forgotten: number; learning: number; dueToday: number; favorites: number;
  bankTotal: number; remaining: number; wordsPerDay: number; wordsToday: number;
  todaySet: { status: 'new' | 'learning' | 'done' | 'bank_finished'; count: number; id?: number; setNo?: number };
  topics: (Topic & { learned: number; total: number })[];
}
export interface NotebookResult {
  words: Card[]; counts: { all: number; learning: number; forgotten: number; mastered: number; due: number; favorites: number };
  upcoming: WordDto[]; topics: Topic[];
}
export interface ReviewAnswer { correct: boolean; answer: number; word: Card; retry: Question | null; status: CardState['status'] }
