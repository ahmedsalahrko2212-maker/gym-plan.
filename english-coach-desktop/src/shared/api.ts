import type { ExamAnswer, ExamDto, ExamReport, ExamsOverview, ProgressDto, ReviewAnswerResult, ReviewDto, Schedule } from './exams';
import type { CareerOverview, CareerQuizResult, CareerSummary, CoachDto, TrackDetail, UnitDetail, Writing, WordState } from './career';
import type { TutorModel, TutorSession, TutorStatus, Minutes, TutorTurn, TutorUsage, PronScores } from './tutor';
import type { ActivityKey, CourseOverview, Drafts, LessonState, PublicDay } from './course';
import type { VideoDetail, VideoLibrary, VideoProgress, VideoQuizResult } from './videos';
import type { Card, NotebookResult, Question, ReviewAnswer, SetDto, SetResult, VocabSummary, WordDto } from './words';
/**
 * The contract between the UI (renderer) and the main process.
 * The renderer has NO Node.js access: everything goes through these typed IPC calls (see preload).
 */

export type Lang = 'ar' | 'en';
export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  language: Lang;
  theme: Theme;
  microphoneId: string; // '' = system default
  speechRate: number;   // 0.6 – 1.2, used for English voice playback
  tutorModel: TutorModel; // Claude model for the AI tutor (price / quality)
}

export const DEFAULT_SETTINGS: Settings = { language: 'ar', theme: 'system', microphoneId: '', speechRate: 0.9, tutorModel: 'claude-opus-5-5' };

/** External services the app can use. Keys are stored encrypted by the OS (Windows DPAPI / macOS Keychain). */
export type SecretName = 'anthropicApiKey' | 'azureSpeechKey';
export interface SecretsStatus {
  encryptionAvailable: boolean;
  anthropicApiKey: { set: boolean; hint: string }; // hint = last 4 characters only
  azureSpeechKey: { set: boolean; hint: string };
  azureRegion: string;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  node: string;
  chrome: string;
  platform: string;
  arch: string;
  dataDir: string;
  dbFile: string;
  dbSizeBytes: number;
  schemaVersion: number;
  isPackaged: boolean;
}

// ---------------- phase 1: accounts, profile, placement, home ----------------
export type Bi = { ar: string; en: string };
export const GOALS = ['fluent_speaking', 'work', 'travel', 'study', 'exams'] as const;
export const SELF_LEVELS = ['absolute_beginner', 'beginner', 'intermediate', 'advanced'] as const;
export type Goal = (typeof GOALS)[number];
export type SelfLevel = (typeof SELF_LEVELS)[number];

export interface User { id: number; email: string; name: string; createdAt: string }
export interface Profile { goal: Goal; dailyMinutes: number; field: string; selfLevel: SelfLevel }
export interface Session { user: User; profile: Profile; hasPlacement: boolean }
export interface LevelInfo { cefr: string; ar: string; en: string }

export interface PlacementQuestionDto { id: string; section: string; tier: number; type: 'choice' | 'listen'; prompt: Bi; text?: string; audio?: string; options: string[] }
export interface PlacementBank { sections: { id: string; title: Bi }[]; questions: PlacementQuestionDto[] }
export interface PlacementDraft { answers: Record<string, number>; idx: number; total?: number }
export interface PlacementResult {
  level: string; levelInfo: LevelInfo; score: number; maxScore: number;
  sections: Record<string, { correct: number; total: number }>; createdAt: string;
}
export interface StageDto { id: string; cefr: string; title: Bi; description: Bi; skills: { ar: string[]; en: string[] }; lessons: number; status: 'skipped' | 'done' | 'current' | 'locked' }
export interface LearningPath {
  level: string; levelInfo: LevelInfo; currentStageIndex: number; progressPercent: number;
  stageProgress: { done: number; total: number }; stages: StageDto[];
}
/** One block of the daily study plan. `phase` = the build phase that makes it usable (later phases). */
export interface PlanItem { key: 'listening' | 'vocabulary' | 'video' | 'conversation' | 'review' | 'quiz'; minutes: number; phase: number; available: boolean }
export interface HomeData {
  user: User; profile: Profile; placement: PlacementResult | null; path: LearningPath | null;
  stats: { wordsLearned: number; streak: number; totalDays: number; studiedToday: boolean };
  plan: { totalMinutes: number; items: PlanItem[] } | null;
  videos: { watched: number; completed: number; total: number } | null;
  tutor: { minutesToday: number; minutesGoal: number; ai: boolean } | null;
  exams: { weekly: Schedule; monthly: Schedule; pendingReviews: number } | null;
  coach: CoachDto | null;
  career: CareerSummary | null;
  words: { learned: number; dueToday: number; forgotten: number; mastered: number; todaySet: VocabSummary['todaySet'] } | null;
  daily: { courseDays: number; completedDays: number; finished: boolean; currentDay: number | null; status: string | null; percent: number; title: Bi | null } | null;
  today: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface CoachApi {
  auth: {
    current(): Promise<Result<Session | null>>;
    register(input: { name: string; email: string; password: string; remember: boolean }): Promise<Result<Session>>;
    login(input: { email: string; password: string; remember: boolean }): Promise<Result<Session>>;
    logout(): Promise<Result<true>>;
    changePassword(current: string, next: string): Promise<Result<true>>;
    deleteAccount(password: string): Promise<Result<true>>;
  };
  profile: {
    update(patch: Partial<Profile> & { name?: string }): Promise<Result<Session>>;
  };
  placement: {
    bank(): Promise<Result<PlacementBank>>;
    draft(): Promise<Result<PlacementDraft | null>>;
    saveDraft(d: PlacementDraft): Promise<Result<true>>;
    submit(answers: Record<string, number | null>): Promise<Result<{ result: PlacementResult; path: LearningPath }>>;
    result(): Promise<Result<{ result: PlacementResult | null; path: LearningPath | null }>>;
  };
  home: { get(): Promise<Result<HomeData>> };
  words: {
    summary(): Promise<Result<VocabSummary>>;
    setPerDay(n: number): Promise<Result<VocabSummary>>;
    todaySet(): Promise<Result<{ set: SetDto; doneToday: boolean }>>;
    quiz(setId: number): Promise<Result<Question[]>>;
    submitQuiz(setId: number, answers: number[]): Promise<Result<{ result: SetResult; summary: VocabSummary }>>;
    review(): Promise<Result<{ items: Question[]; dueTotal: number }>>;
    answer(qid: string, answer: number): Promise<Result<ReviewAnswer>>;
    notebook(filter: { q?: string; topic?: string; status?: string }): Promise<Result<NotebookResult>>;
    word(id: string): Promise<Result<{ word: Card | (WordDto & { state: null }); history: { study_date: string; correct: number; kind: string }[] }>>;
    favorite(id: string, on: boolean): Promise<Result<boolean>>;
    getDraft(key: string): Promise<Result<Record<string, unknown> | null>>;
    saveDraft(key: string, data: Record<string, unknown>): Promise<Result<true>>;
  };
  videos: {
    library(): Promise<Result<VideoLibrary>>;
    detail(id: string): Promise<Result<{ video: VideoDetail; progress: VideoProgress }>>;
    watched(id: string): Promise<Result<VideoProgress>>;
    quiz(id: string, answers: number[]): Promise<Result<{ result: VideoQuizResult; progress: VideoProgress }>>;
    keyword(id: string, en: string): Promise<Result<{ added: boolean; wordId: string }>>;
  };
  tutor: {
    status(): Promise<Result<TutorStatus>>;
    start(scenario: string): Promise<Result<{ session: TutorSession } & Minutes>>;
    open(id: number): Promise<Result<{ session: TutorSession } & Minutes>>;
    heartbeat(id: number): Promise<Result<{ durationMs: number } & Minutes>>;
    turn(id: number, input: { text?: string; help?: boolean; pronunciation?: PronScores | null }): Promise<Result<{ learner: TutorTurn; tutor: TutorTurn; usage: TutorUsage } & Minutes>>;
    end(id: number): Promise<Result<{ session: TutorSession } & Minutes>>;
    saveWords(id: number): Promise<Result<{ added: number }>>;
    recognize(wav: Uint8Array, ref?: string): Promise<Result<{ text: string; status: string; pronunciation: PronScores | null }>>;
    tts(text: string, slow: boolean): Promise<Result<Uint8Array>>;
  };
  career: {
    overview(): Promise<Result<CareerOverview>>;
    setTrack(id: string): Promise<Result<{ current: string }>>;
    track(id: string): Promise<Result<TrackDetail>>;
    saveWords(id: string, wordId?: string): Promise<Result<{ added: number; states: Record<string, WordState> }>>;
    trackQuiz(id: string, answers: number[]): Promise<Result<CareerQuizResult>>;
    unit(id: string): Promise<Result<UnitDetail>>;
    unitQuiz(id: string, answers: number[]): Promise<Result<CareerQuizResult>>;
    write(taskId: string, text: string): Promise<Result<{ writing: Writing; passed: boolean; aiError: string | null }>>;
  };
  coach: { plan(): Promise<Result<CoachDto | null>> };
  exams: {
    overview(): Promise<Result<ExamsOverview>>;
    start(type: 'weekly' | 'monthly'): Promise<Result<{ examId: number }>>;
    get(id: number): Promise<Result<ExamDto>>;
    answer(id: number, idx: number, a: { choice?: number; skip?: boolean }): Promise<Result<{ saved: ExamAnswer; answered: number; total: number }>>;
    speak(id: number, idx: number, wav: Uint8Array): Promise<Result<{ saved: ExamAnswer }>>;
    submit(id: number): Promise<Result<{ report: ExamReport }>>;
    review(id: number): Promise<Result<ReviewDto>>;
    reviewAnswer(id: number, idx: number, a: { choice: number }): Promise<Result<ReviewAnswerResult>>;
    reviewSpeak(id: number, idx: number, wav: Uint8Array): Promise<Result<ReviewAnswerResult>>;
    reviewFinish(id: number): Promise<Result<{ score: number; done: boolean; required: number }>>;
    progress(): Promise<Result<ProgressDto>>;
  };
  lessons: {
    overview(): Promise<Result<CourseOverview>>;
    open(day: number): Promise<Result<{ content: PublicDay; state: LessonState; drafts: Drafts }>>;
    start(day: number, key: ActivityKey): Promise<Result<LessonState>>;
    pause(day: number, key: ActivityKey): Promise<Result<LessonState>>;
    heartbeat(day: number): Promise<Result<LessonState>>;
    task(day: number, key: ActivityKey, result: unknown): Promise<Result<{ result: Record<string, unknown>; state: LessonState }>>;
    saveDraft(day: number, key: ActivityKey, data: Record<string, unknown>): Promise<Result<true>>;
    complete(day: number): Promise<Result<{ state: LessonState; overview: CourseOverview }>>;
  };
  app: {
    info(): Promise<Result<AppInfo>>;
    openDataFolder(): Promise<Result<true>>;
    openExternal(url: string): Promise<Result<true>>;
  };
  settings: {
    get(): Promise<Result<Settings>>;
    set(patch: Partial<Settings>): Promise<Result<Settings>>;
  };
  secrets: {
    status(): Promise<Result<SecretsStatus>>;
    set(name: SecretName, value: string): Promise<Result<SecretsStatus>>;
    clear(name: SecretName): Promise<Result<SecretsStatus>>;
    setAzureRegion(region: string): Promise<Result<SecretsStatus>>;
  };
}

/** IPC channel names (one place, used by main and preload). */
export const CH = {
  appInfo: 'app:info',
  openDataFolder: 'app:openDataFolder',
  openExternal: 'app:openExternal',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  secretsStatus: 'secrets:status',
  secretsSet: 'secrets:set',
  secretsClear: 'secrets:clear',
  secretsRegion: 'secrets:region',
  authCurrent: 'auth:current', authRegister: 'auth:register', authLogin: 'auth:login', authLogout: 'auth:logout',
  authPassword: 'auth:password', authDelete: 'auth:delete',
  profileUpdate: 'profile:update',
  placementBank: 'placement:bank', placementDraft: 'placement:draft', placementSaveDraft: 'placement:saveDraft',
  placementSubmit: 'placement:submit', placementResult: 'placement:result',
  homeGet: 'home:get',
  wordsSummary: 'words:summary', wordsPerDay: 'words:perDay', wordsToday: 'words:today', wordsQuiz: 'words:quiz', wordsSubmit: 'words:submit',
  wordsReview: 'words:review', wordsAnswer: 'words:answer', wordsNotebook: 'words:notebook', wordsWord: 'words:word', wordsFavorite: 'words:favorite', wordsGetDraft: 'words:getDraft', wordsSaveDraft: 'words:saveDraft',
  videosLibrary: 'videos:library', videosDetail: 'videos:detail', videosWatched: 'videos:watched', videosQuiz: 'videos:quiz', videosKeyword: 'videos:keyword',
  tutorStatus: 'tutor:status', tutorStart: 'tutor:start', tutorOpen: 'tutor:open', tutorBeat: 'tutor:beat', tutorTurn: 'tutor:turn', tutorEnd: 'tutor:end',
  tutorSaveWords: 'tutor:saveWords', tutorRecognize: 'tutor:recognize', tutorTts: 'tutor:tts',
  careerOverview: 'career:overview', careerSetTrack: 'career:setTrack', careerTrack: 'career:track', careerSaveWords: 'career:saveWords', careerTrackQuiz: 'career:trackQuiz',
  careerUnit: 'career:unit', careerUnitQuiz: 'career:unitQuiz', careerWrite: 'career:write', coachPlan: 'coach:plan',
  examsOverview: 'exams:overview', examsStart: 'exams:start', examsGet: 'exams:get', examsAnswer: 'exams:answer', examsSpeak: 'exams:speak', examsSubmit: 'exams:submit',
  examsReview: 'exams:review', examsReviewAnswer: 'exams:reviewAnswer', examsReviewSpeak: 'exams:reviewSpeak', examsReviewFinish: 'exams:reviewFinish', examsProgress: 'exams:progress',
  lessonsOverview: 'lessons:overview', lessonsOpen: 'lessons:open', lessonsStart: 'lessons:start', lessonsPause: 'lessons:pause',
  lessonsHeartbeat: 'lessons:heartbeat', lessonsTask: 'lessons:task', lessonsDraft: 'lessons:draft', lessonsComplete: 'lessons:complete',
} as const;

export const AZURE_REGIONS = ['eastus', 'westeurope', 'uaenorth', 'qatarcentral', 'northeurope', 'westus2', 'southeastasia'] as const;
