import { useState, type FormEvent } from 'react';
import { useApp } from '../lib/settings';
import { useAuth } from '../lib/auth';
import type { ApiError } from '../lib/api';
import Icon from '../components/Icon';

/** Full-window sign-in / sign-up screen (accounts are local to this computer). */
export default function LoginPage() {
  const { t, s, settings, update } = useApp();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', remember: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mode === 'login') await login(form.email, form.password, form.remember);
      else await register(form.name, form.email, form.password, form.remember);
    } catch (err) { setError(t(`errors.${(err as ApiError).code}`)); } finally { setBusy(false); }
  };
  const swap = (m: 'login' | 'register') => { setMode(m); setError(''); };

  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="brand"><span className="brand-mark">En</span><div className="brand-text"><strong>{t('appName')}</strong><small>English Coach</small></div></div>
        <h1>{t('auth.welcomeTitle')}</h1>
        <p>{t('auth.welcomeText')}</p>
        <ul className="feature-list">{s.auth.features.map((f) => <li key={f}><Icon name="check" size={18} /> {f}</li>)}</ul>
        <div className="hero-bubbles" dir="ltr" aria-hidden="true"><span>Hello! 👋</span><span>How are you?</span><span>Nice to meet you!</span></div>
      </section>
      <section className="auth-panel">
        <button type="button" className="lang-btn auth-lang" onClick={() => update({ language: settings.language === 'ar' ? 'en' : 'ar' })} data-testid="lang-toggle">
          <Icon name="globe" size={18} /> {settings.language === 'ar' ? 'English' : 'العربية'}
        </button>
        <div className="auth-card card">
          <div className="seg wide" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => swap('login')} data-testid="tab-login">{t('auth.login')}</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'on' : ''} onClick={() => swap('register')} data-testid="tab-register">{t('auth.register')}</button>
          </div>
          <form onSubmit={submit} className="auth-form" noValidate>
            {mode === 'register' && (
              <label className="field"><span>{t('auth.name')}</span>
                <input name="name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={60} autoFocus data-testid="name" /></label>
            )}
            <label className="field"><span>{t('auth.email')}</span>
              <input name="email" type="email" dir="ltr" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required autoFocus={mode === 'login'} data-testid="email" /></label>
            <label className="field"><span>{t('auth.password')}</span>
              <input name="password" type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} data-testid="password" />
              {mode === 'register' && <small className="muted">{t('auth.passwordHint')}</small>}
            </label>
            <label className="check-line"><input type="checkbox" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} data-testid="remember" /> {t('auth.remember')}</label>
            {error && <div className="alert alert-error" role="alert" data-testid="auth-error">{error}</div>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="auth-submit">{busy ? '…' : mode === 'login' ? t('auth.submitLogin') : t('auth.submitRegister')}</button>
          </form>
          <p className="muted small center">🔒 {t('auth.localNote')}</p>
        </div>
      </section>
    </div>
  );
}
