/**
 * Preload: the only bridge between the sandboxed UI and the main process.
 * Exposes a small typed API as window.coach — no Node.js, no raw ipcRenderer.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { CH, type CoachApi } from '../shared/api';

const call = (ch: string, ...args: unknown[]) => ipcRenderer.invoke(ch, ...args);

const api: CoachApi = {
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
