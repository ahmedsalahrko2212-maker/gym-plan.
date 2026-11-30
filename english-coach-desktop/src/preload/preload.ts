/**
 * Preload: the only bridge between the sandboxed UI and the main process.
 * Exposes a small typed API as window.coach — no Node.js, no raw ipcRenderer.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { CH, type CoachApi } from '../shared/api';

const call = (ch: string, ...args: unknown[]) => ipcRenderer.invoke(ch, ...args);

const api: CoachApi = {
  auth: {
    current: () => call(CH.authCurrent),
    register: (input) => call(CH.authRegister, input),
    login: (input) => call(CH.authLogin, input),
    logout: () => call(CH.authLogout),
    changePassword: (current, next) => call(CH.authPassword, current, next),
    deleteAccount: (password) => call(CH.authDelete, password),
  },
  profile: { update: (patch) => call(CH.profileUpdate, patch) },
  placement: {
    bank: () => call(CH.placementBank),
    draft: () => call(CH.placementDraft),
    saveDraft: (d) => call(CH.placementSaveDraft, d),
    submit: (answers) => call(CH.placementSubmit, answers),
    result: () => call(CH.placementResult),
  },
  home: { get: () => call(CH.homeGet) },
  words: {
    summary: () => call(CH.wordsSummary),
    setPerDay: (n) => call(CH.wordsPerDay, n),
    todaySet: () => call(CH.wordsToday),
    quiz: (id) => call(CH.wordsQuiz, id),
    submitQuiz: (id, answers) => call(CH.wordsSubmit, id, answers),
    review: () => call(CH.wordsReview),
    answer: (qid, a) => call(CH.wordsAnswer, qid, a),
    notebook: (f) => call(CH.wordsNotebook, f),
    word: (id) => call(CH.wordsWord, id),
    favorite: (id, on) => call(CH.wordsFavorite, id, on),
    getDraft: (key) => call(CH.wordsGetDraft, key),
    saveDraft: (key, data) => call(CH.wordsSaveDraft, key, data),
  },
  videos: {
    library: () => call(CH.videosLibrary),
    detail: (id) => call(CH.videosDetail, id),
    watched: (id) => call(CH.videosWatched, id),
    quiz: (id, a) => call(CH.videosQuiz, id, a),
    keyword: (id, en) => call(CH.videosKeyword, id, en),
  },
  career: {
    overview: () => call(CH.careerOverview),
    setTrack: (id) => call(CH.careerSetTrack, id),
    track: (id) => call(CH.careerTrack, id),
    saveWords: (id, wordId) => call(CH.careerSaveWords, id, wordId),
    trackQuiz: (id, answers) => call(CH.careerTrackQuiz, id, answers),
    unit: (id) => call(CH.careerUnit, id),
    unitQuiz: (id, answers) => call(CH.careerUnitQuiz, id, answers),
    write: (taskId, text) => call(CH.careerWrite, taskId, text),
  },
  coach: { plan: () => call(CH.coachPlan) },
  exams: {
    overview: () => call(CH.examsOverview),
    start: (type) => call(CH.examsStart, type),
    get: (id) => call(CH.examsGet, id),
    answer: (id, idx, a) => call(CH.examsAnswer, id, idx, a),
    speak: (id, idx, wav) => call(CH.examsSpeak, id, idx, wav),
    submit: (id) => call(CH.examsSubmit, id),
    review: (id) => call(CH.examsReview, id),
    reviewAnswer: (id, idx, a) => call(CH.examsReviewAnswer, id, idx, a),
    reviewSpeak: (id, idx, wav) => call(CH.examsReviewSpeak, id, idx, wav),
    reviewFinish: (id) => call(CH.examsReviewFinish, id),
    progress: () => call(CH.examsProgress),
  },
  tutor: {
    status: () => call(CH.tutorStatus),
    start: (sc) => call(CH.tutorStart, sc),
    open: (id) => call(CH.tutorOpen, id),
    heartbeat: (id) => call(CH.tutorBeat, id),
    turn: (id, input) => call(CH.tutorTurn, id, input),
    end: (id) => call(CH.tutorEnd, id),
    saveWords: (id) => call(CH.tutorSaveWords, id),
    recognize: (wav, ref) => call(CH.tutorRecognize, wav, ref),
    tts: (text, slow) => call(CH.tutorTts, text, slow),
  },
  lessons: {
    overview: () => call(CH.lessonsOverview),
    open: (day) => call(CH.lessonsOpen, day),
    start: (day, key) => call(CH.lessonsStart, day, key),
    pause: (day, key) => call(CH.lessonsPause, day, key),
    heartbeat: (day) => call(CH.lessonsHeartbeat, day),
    task: (day, key, result) => call(CH.lessonsTask, day, key, result),
    saveDraft: (day, key, data) => call(CH.lessonsDraft, day, key, data),
    complete: (day) => call(CH.lessonsComplete, day),
  },
  app: {
    info: () => call(CH.appInfo),
    openDataFolder: () => call(CH.openDataFolder),
    openExternal: (url) => call(CH.openExternal, url),
  },
  settings: {
    get: () => call(CH.settingsGet),
    set: (patch) => call(CH.settingsSet, patch),
  },
  secrets: {
    status: () => call(CH.secretsStatus),
    set: (name, value) => call(CH.secretsSet, name, value),
    clear: (name) => call(CH.secretsClear, name),
    setAzureRegion: (region) => call(CH.secretsRegion, region),
  },
};

contextBridge.exposeInMainWorld('coach', api);
