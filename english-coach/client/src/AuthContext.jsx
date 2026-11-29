import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';
import { useI18n } from './i18n/I18nContext.jsx';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const { setLang } = useI18n();
  const [state, setState] = useState({ loading: true, user: null, profile: null, hasPlacement: false });

  const refresh = useCallback(async () => {
    try {
      const me = await api('GET', '/api/auth/me');
      setState({ loading: false, ...me });
      if (me.profile?.uiLanguage) setLang(me.profile.uiLanguage);
    } catch {
      setState({ loading: false, user: null, profile: null, hasPlacement: false });
    }
  }, [setLang]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onExpired = () => refresh();
    window.addEventListener('ec:unauthorized', onExpired);
    return () => window.removeEventListener('ec:unauthorized', onExpired);
  }, [refresh]);

  const login = async (email, password) => { await api('POST', '/api/auth/login', { email, password }); await refresh(); };
  const register = async (name, email, password, uiLanguage) => {
    await api('POST', '/api/auth/register', { name, email, password, uiLanguage });
    await refresh();
  };
  const logout = async () => {
    await api('POST', '/api/auth/logout');
    setState({ loading: false, user: null, profile: null, hasPlacement: false });
  };

  return <AuthCtx.Provider value={{ ...state, refresh, login, register, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
