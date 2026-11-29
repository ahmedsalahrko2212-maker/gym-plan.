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
}

export const DEFAULT_SETTINGS: Settings = { language: 'ar', theme: 'system', microphoneId: '', speechRate: 0.9 };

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

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface CoachApi {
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
} as const;

export const AZURE_REGIONS = ['eastus', 'westeurope', 'uaenorth', 'qatarcentral', 'northeurope', 'westus2', 'southeastasia'] as const;
