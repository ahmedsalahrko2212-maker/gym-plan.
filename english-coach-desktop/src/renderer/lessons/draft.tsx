import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ActivityKey } from '../../shared/course';
import { bridge, call } from '../lib/api';

/**
 * In-activity progress (answers, opened cards, conversation turn…) saved to the local database as you go,
 * so closing the program in the middle of an activity loses nothing.
 */
type Data = Record<string, unknown>;
interface Ctx { data: Data; set(k: string, v: unknown): void }
const DraftCtx = createContext<Ctx | null>(null);

export function DraftProvider({ day, activity, initial, readOnly, children }: { day: number; activity: ActivityKey; initial?: Data; readOnly: boolean; children: ReactNode }) {
  const [data, setData] = useState<Data>(initial ?? {});
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const latest = useRef(data);
  const dirty = useRef(false);

  const flush = useCallback(() => {
    if (!dirty.current || readOnly) return;
    dirty.current = false;
    call(bridge().lessons.saveDraft(day, activity, latest.current)).catch(() => { /* lesson closed/completed meanwhile */ });
  }, [day, activity, readOnly]);

  const set = useCallback((k: string, v: unknown) => {
    setData((d) => {
      const next = { ...d, [k]: typeof v === 'function' ? (v as (p: unknown) => unknown)(d[k]) : v };
      latest.current = next;
      return next;
    });
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 250);
  }, [flush]);

  useEffect(() => () => { clearTimeout(timer.current); flush(); }, [flush]); // save on leaving the activity
  return <DraftCtx.Provider value={{ data, set }}>{children}</DraftCtx.Provider>;
}

/** Like useState, but the value is part of the activity's saved draft. */
export function useField<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const c = useContext(DraftCtx)!;
  const value = (key in c.data ? c.data[key] : initial) as T;
  const setter = useCallback((v: T | ((prev: T) => T)) => {
    c.set(key, typeof v === 'function' ? (prev: unknown) => (v as (p: T) => T)((prev ?? initial) as T) : v);
  }, [c, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setter];
}
