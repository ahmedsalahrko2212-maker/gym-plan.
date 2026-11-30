/** Settings and encrypted secrets, saved immediately in the local database. */
import type { DB } from './db';
import { TUTOR_MODELS, type TutorModel } from '../shared/tutor';
import { AZURE_REGIONS, DEFAULT_SETTINGS, type SecretName, type SecretsStatus, type Settings } from '../shared/api';

export interface Crypto {
  isEncryptionAvailable(): boolean;
  encryptString(s: string): Buffer;
  decryptString(b: Buffer): string;
}

export class AppError extends Error {
  constructor(public code: string) { super(code); }
}

const SECRET_NAMES: SecretName[] = ['anthropicApiKey', 'azureSpeechKey'];

/** Validate a partial settings update; unknown keys and bad values are rejected (never stored). */
export function validateSettings(patch: unknown): Partial<Settings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new AppError('invalid_settings');
  const p = patch as Record<string, unknown>;
  const out: Partial<Settings> = {};
  for (const [k, v] of Object.entries(p)) {
    switch (k) {
      case 'language': if (v !== 'ar' && v !== 'en') throw new AppError('invalid_settings'); out.language = v; break;
      case 'theme': if (v !== 'system' && v !== 'light' && v !== 'dark') throw new AppError('invalid_settings'); out.theme = v; break;
      case 'microphoneId': if (typeof v !== 'string' || v.length > 300) throw new AppError('invalid_settings'); out.microphoneId = v; break;
      case 'tutorModel': if (!TUTOR_MODELS.includes(v as TutorModel)) throw new AppError('invalid_settings'); out.tutorModel = v as TutorModel; break;
      case 'speechRate': if (typeof v !== 'number' || !(v >= 0.6 && v <= 1.2)) throw new AppError('invalid_settings'); out.speechRate = Math.round(v * 100) / 100; break;
      default: throw new AppError('invalid_settings');
    }
  }
  return out;
}

export function createStore(db: DB, crypto: Crypto) {
  const q = {
    all: db.prepare('SELECT key, value FROM settings'),
    put: db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`),
    secret: db.prepare('SELECT cipher, hint FROM secrets WHERE name = ?'),
    putSecret: db.prepare(`INSERT INTO secrets (name, cipher, hint) VALUES (?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET cipher = excluded.cipher, hint = excluded.hint, updated_at = datetime('now')`),
    delSecret: db.prepare('DELETE FROM secrets WHERE name = ?'),
  };

  function rawGet(key: string): string | undefined {
    return (q.all.all() as { key: string; value: string }[]).find((r) => r.key === key)?.value;
  }

  function getSettings(): Settings {
    const rows = q.all.all() as { key: string; value: string }[];
    const s: Settings = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (!(r.key in DEFAULT_SETTINGS)) continue;
      try { Object.assign(s, validateSettings({ [r.key]: JSON.parse(r.value) })); } catch { /* ignore a bad stored value, keep default */ }
    }
    return s;
  }

  function setSettings(patch: unknown): Settings {
    const clean = validateSettings(patch);
    db.exec('BEGIN');
    try {
      for (const [k, v] of Object.entries(clean)) q.put.run(k, JSON.stringify(v));
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return getSettings();
  }

  function secretsStatus(): SecretsStatus {
    const one = (n: SecretName) => { const r = q.secret.get(n) as { hint: string } | undefined; return { set: Boolean(r), hint: r?.hint ?? '' }; };
    return {
      encryptionAvailable: crypto.isEncryptionAvailable(),
      anthropicApiKey: one('anthropicApiKey'),
      azureSpeechKey: one('azureSpeechKey'),
      azureRegion: rawGet('azureRegion') ? JSON.parse(rawGet('azureRegion')!) : 'eastus',
    };
  }

  function setSecret(name: unknown, value: unknown): SecretsStatus {
    if (!SECRET_NAMES.includes(name as SecretName)) throw new AppError('invalid_secret');
    const v = typeof value === 'string' ? value.trim() : '';
    if (v.length < 16 || v.length > 400 || /\s/.test(v)) throw new AppError('invalid_key_format');
    if (name === 'anthropicApiKey' && !v.startsWith('sk-ant-')) throw new AppError('invalid_key_format');
    if (!crypto.isEncryptionAvailable()) throw new AppError('encryption_unavailable');
    q.putSecret.run(name as string, crypto.encryptString(v).toString('base64'), v.slice(-4));
    return secretsStatus();
  }

  function clearSecret(name: unknown): SecretsStatus {
    if (!SECRET_NAMES.includes(name as SecretName)) throw new AppError('invalid_secret');
    q.delSecret.run(name as string);
    return secretsStatus();
  }

  function setAzureRegion(region: unknown): SecretsStatus {
    if (!AZURE_REGIONS.includes(region as (typeof AZURE_REGIONS)[number])) throw new AppError('invalid_region');
    q.put.run('azureRegion', JSON.stringify(region));
    return secretsStatus();
  }

  /** Main process only (later phases call AI / speech services with it). Never sent to the UI. */
  function azureRegion(): string { const v = rawGet('azureRegion'); return v ? JSON.parse(v) : 'eastus'; }
  function readSecret(name: SecretName): string | null {
    const r = q.secret.get(name) as { cipher: string } | undefined;
    if (!r) return null;
    try { return crypto.decryptString(Buffer.from(r.cipher, 'base64')); } catch { return null; }
  }

  function getWindowState(): { width: number; height: number; x?: number; y?: number; maximized?: boolean } | null {
    const v = rawGet('windowState');
    try { return v ? JSON.parse(v) : null; } catch { return null; }
  }
  function setWindowState(s: object) { q.put.run('windowState', JSON.stringify(s)); }

  /** Internal values (not user settings), e.g. the "remember me" token. */
  const kv = {
    get: (key: string): string | null => { const v = rawGet(key); try { return v ? JSON.parse(v) : null; } catch { return null; } },
    set: (key: string, value: string) => { q.put.run(key, JSON.stringify(value)); },
    del: (key: string) => { db.prepare('DELETE FROM settings WHERE key = ?').run(key); },
  };

  return { kv, azureRegion, getSettings, setSettings, secretsStatus, setSecret, clearSecret, setAzureRegion, readSecret, getWindowState, setWindowState };
}

export type Store = ReturnType<typeof createStore>;
