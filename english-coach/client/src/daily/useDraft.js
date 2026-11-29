import { useEffect, useState } from 'react';

/** useState that is also saved in localStorage, so in-activity progress survives closing the app. */
export function useDraft(key, initial) {
  const [value, setValue] = useState(() => {
    try { const v = localStorage.getItem(key); if (v != null) return JSON.parse(v); } catch { /* ignore */ }
    return typeof initial === 'function' ? initial() : initial;
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }, [key, value]);
  return [value, setValue];
}

export function clearDrafts(prefix) {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(prefix)).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

export const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
