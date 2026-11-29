import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { STRINGS } from './strings.js';

const I18nCtx = createContext(null);
const KEY = 'ec_lang';

function readLang() {
  try { const v = localStorage.getItem(KEY); if (v === 'ar' || v === 'en') return v; } catch { /* ignore */ }
  return 'ar';
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(readLang);

  useEffect(() => {
    const el = document.documentElement;
    el.lang = lang;
    el.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  }, [lang]);

  const value = useMemo(() => {
    const dict = STRINGS[lang];
    /** t('dash.lessonOf', {n:1,t:20}) */
    const t = (path, vars) => {
      let v = path.split('.').reduce((o, k) => (o == null ? o : o[k]), dict);
      if (typeof v === 'string' && vars) v = v.replace(/\{(\w+)\}/g, (_, k) => fmt(vars[k]));
      return v ?? path;
    };
    // Western digits in both languages: the Arabic-Indic zero (٠) reads like a dot.
    const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
    const fmt = (n) => (typeof n === 'number' ? n.toLocaleString(locale) : String(n ?? ''));
    const pct = (n) => (n / 100).toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 });
    /** Pick the right language from a {ar, en} object coming from the API. */
    const pick = (obj) => (obj && typeof obj === 'object' ? obj[lang] ?? obj.en : obj);
    return { lang, setLang: setLangState, t, fmt, pct, pick, dir: lang === 'ar' ? 'rtl' : 'ltr' };
  }, [lang]);

  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export const useI18n = () => useContext(I18nCtx);
