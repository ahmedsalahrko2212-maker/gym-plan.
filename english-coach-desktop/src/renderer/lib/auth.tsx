import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '../../shared/api';
import { bridge, call } from './api';

interface AuthCtx {
  session: Session | null;
  loading: boolean;
  refresh(): Promise<void>;
  login(email: string, password: string, remember: boolean): Promise<void>;
  register(name: string, email: string, password: string, remember: boolean): Promise<void>;
  logout(): Promise<void>;
  setSession(s: Session | null): void;
}

const Ctx = createContext<AuthCtx | null>(null);

/** Who is using the program right now (the main process keeps the real session). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try { setSession(await call(bridge().auth.current())); } catch { setSession(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const value: AuthCtx = {
    session, loading, refresh, setSession,
    login: async (email, password, remember) => { setSession(await call(bridge().auth.login({ email, password, remember }))); },
    register: async (name, email, password, remember) => { setSession(await call(bridge().auth.register({ name, email, password, remember }))); },
    logout: async () => { await call(bridge().auth.logout()); setSession(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider missing');
  return c;
}
