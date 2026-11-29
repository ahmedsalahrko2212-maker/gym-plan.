import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type Settings } from '../../shared/api';
import { STRINGS, type Strings } from '../i18n/strings';
import { bridge, call, ApiError } from './api';

type Save = 'idle' | 'saving' | 'saved' | 'error';

interface Ctx {
  settings: Settings;
  update(patch: Partial<Settings>): Promise<void>;
  saveState: Save;
  error: string;
  /** t('home.dbOk', { v: 1 }) — dotted path into the strings of the current language */
  t(path: string, vars?: Record<string, string | number>): string;
  s: Strings;
  lang: Settings['language'];
  fmt(n: number): string;
}

const SettingsCtx = createContext<Ctx | null>(null);

function lookup(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** Loads settings from the local database, applies language/direction/theme, saves every change immediately. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saveState, setSaveState] = useState<Save>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    call(bridge().settings.get()).then(setSettings).catch((e: ApiError) => { setError(e.code); setSettings(DEFAULT_SETTINGS); });
  }, []);

  useEffect(() => {
    if (!settings) return;
    const el = document.documentElement;
    el.lang = settings.language;
    el.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    if (settings.theme === 'system') el.removeAttribute('data-theme'); else el.setAttribute('data-theme', settings.theme);
  }, [settings]);

  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings((cur) => (cur ? { ...cur, ...patch } : cur)); // instant UI
    setSaveState('saving'); setError('');
    try {
      setSettings(await call(bridge().settings.set(patch)));
      setSaveState('saved');
    } catch (e) {
      setError((e as ApiError).code); setSaveState('error');
      call(bridge().settings.get()).then(setSettings).catch(() => {});
    }
  }, []);

  const value = useMemo<Ctx | null>(() => {
    if (!settings) return null;
    const s = STRINGS[settings.language];
    const locale = settings.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'; // Western digits in both languages
    const fmt = (n: number) => n.toLocaleString(locale);
    const t = (path: string, vars?: Record<string, string | number>) => {
      const v = lookup(s, path);
      if (typeof v !== 'string') return path;
      return vars ? v.replace(/\{(\w+)\}/g, (_, k: string) => (typeof vars[k] === 'number' ? fmt(vars[k] as number) : String(vars[k] ?? ''))) : v;
    };
    return { settings, update, saveState, error, t, s, lang: settings.language, fmt };
  }, [settings, update, saveState, error]);

  if (!value) return <div className="boot"><div className="spinner" /></div>;
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(SettingsCtx);
  if (!c) throw new Error('SettingsProvider missing');
  return c;
}
