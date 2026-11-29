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
