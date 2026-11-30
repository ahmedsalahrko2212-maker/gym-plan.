/** Phase 6 — exams, personalised reviews and progress, shared by the main process and the UI. */
import type { Bi } from './course';

export const SKILLS = ['listening', 'vocabulary', 'sentences', 'conversation', 'pronunciation', 'expressions'] as const;
export type Skill = (typeof SKILLS)[number];
export type ExamType = 'weekly' | 'monthly';
export type ItemKind = 'word_meaning' | 'word_reverse' | 'word_gap' | 'word_listen' | 'listen_meaning' | 'listen_text' | 'read_meaning' | 'ar_to_en' | 'reply' | 'situation' | 'speak';
export type Source = { type: 'day'; day: number } | { type: 'video'; id: string; title: Bi } | { type: 'word'; id: string };

/** What the UI sees of a question (answer + source only after the exam is submitted). */
export interface ExamItem {
  idx: number; skill: Skill; kind: ItemKind;
  options?: string[];
  audio?: string; text?: string; ar?: string; word?: string; ipa?: string; sentence?: string | null; hint?: string;
  coachAr?: string; situation?: Bi; ref?: string;
  answer?: number; source?: Source;
}
export interface ExamAnswer { choice?: number; skipped?: boolean; score?: number | null; transcript?: string; method?: 'azure' | 'skipped'; words?: { word: string; accuracy: number }[] }
export type ExamAnswers = Record<string, ExamAnswer>;

export type ScheduleStatus = 'available' | 'locked' | 'in_progress' | 'review_required' | 'retake_available';
export interface Schedule {
  status: ScheduleStatus; examId?: number; dueDate?: string; daysLeft?: number; lastExamId?: number | null; lastScore?: number | null; lastPassed?: boolean | null;
  pendingReviews?: number; retakeOf?: number;
}
export interface StageInfo { index: number; cefr: string; title: Bi; next: { cefr: string; title: Bi } | null; level: { cefr: string; ar: string; en: string } }
export interface SectionScore { skill: Skill; total: number; correct: number; assessed: boolean; score: number | null; status: 'strong' | 'ok' | 'weak' | 'not_assessed' }
export interface HistoryRow { id: number; type: ExamType; date: string; overall: number | null; passed: boolean | null; retake: boolean; sections: { skill: Skill; score: number | null; assessed: boolean }[] | null }
export interface ExamsOverview {
  today: string; stage: StageInfo; weekly: Schedule; monthly: Schedule;
  passRules: { overall: number; skill: number; review: number };
  reviews: { id: number; examId: number; skill: Skill; count: number; createdDate: string }[];
  history: HistoryRow[];
}
export interface Recommendation { skill: Skill; status: SectionScore['status']; advice: Bi; link: string; linkLabel: Bi }
type Pct = number | null;
export interface Development {
  listening: { examNow: Pct; weeklyAvg: Pct; examBefore: Pct; videoQuizNow: Pct; videoQuizBefore: Pct; videosWatchedNow: number };
  conversation: { examNow: Pct; weeklyAvg: Pct; examBefore: Pct; tutorNow: TutorPeriod; tutorBefore: TutorPeriod };
  pronunciation: { examNow: Pct; weeklyAvg: Pct; examBefore: Pct; tutorNow: Pct; tutorBefore: Pct };
}
export interface TutorPeriod { sessions: number; minutes: number; sentences: number; correctionsPer10: number | null }
export interface ExamReport {
  type: ExamType; overall: number; passed: boolean; rules: { overall: number; skill: number };
  sections: SectionScore[]; strengths: Skill[]; weaknesses: Skill[]; needsWork: Skill[]; notAssessed: Skill[];
  recommendations: Recommendation[];
  lessonsToRedo: ({ type: 'day'; day: number; skill: Skill } | { type: 'video'; id: string; title: Bi; skill: Skill })[];
  missedWords: { id: string; en: string; ar: string }[];
  reviews: { id: number; skill: Skill; count: number }[];
  comparison?: { previous: { id: number; date: string; overall: number } | null; overallDelta: number | null; skills: { skill: Skill; now: number | null; before: number | null; delta: number | null }[] };
  development?: Development;
  promotion?: { from: StageInfo; to: StageInfo } | null;
  notReadyBecause?: string[];
}
export interface ExamDto {
  id: number; type: ExamType; status: 'in_progress' | 'completed'; createdDate: string; completedDate: string | null; retake: boolean;
  items: ExamItem[]; answers: ExamAnswers; report: ExamReport | null; speech: 'azure' | 'local';
}
export interface ReviewDto {
  id: number; examId: number; skill: Skill; status: 'pending' | 'done'; score: number | null; items: ExamItem[];
  answers: Record<string, { choice?: number; score?: number; correct: boolean; transcript?: string }>;
  recommendation: { advice: Bi; link: string; linkLabel: Bi }; speech: 'azure' | 'local';
}
export interface ReviewAnswerResult { correct: boolean; answer: number | null; score?: number; transcript?: string }

/** Level & progress page: everything measured from the learner's real activity. */
export interface ProgressDto {
  today: string; stage: StageInfo; stageProgress: { done: number; total: number }; progressPercent: number;
  totals: { studyMinutes: number; studyDays: number; streak: number; bestStreak: number; lessons: number; courseDays: number; words: number; mastered: number; videos: number; videosTotal: number; tutorSessions: number; tutorMinutes: number; exams: number; passed: number };
  days: { date: string; minutes: number }[];           // last 30 days, oldest first
  skills: { skill: Skill; score: number | null; from: 'exam' | null }[];   // latest assessed score per skill
  history: HistoryRow[];                                // oldest first
  placement: { level: string; cefr: string; percent: number; date: string } | null;
  passRules: { overall: number; skill: number };
}
