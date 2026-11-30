import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';
import LangToggle from '../components/LangToggle.jsx';
import Icon from '../components/Icon.jsx';

export default function LoginPage() {
  const { t, lang } = useI18n();
  const { login, register } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form.name, form.email, form.password, lang);
      nav(mode === 'register' ? '/placement' : loc.state?.from || '/dashboard', { replace: true });
    } catch (err) {
      setError(t(`errors.${err.code}`) === `errors.${err.code}` ? t('errors.generic') : t(`errors.${err.code}`));
    } finally { setBusy(false); }
  };

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="brand brand-light"><span className="brand-mark">En</span><span className="brand-name">{t('appName')}</span></div>
        <h1>{t('auth.welcomeTitle')}</h1>
        <p>{t('tagline')}</p>
        <ul className="feature-list">
          {t('auth.features').map((f) => <li key={f}><span className="check"><Icon name="check" size={16} /></span>{f}</li>)}
        </ul>
        <div className="hero-bubbles" aria-hidden>
          <span>Hello!</span><span>How are you?</span><span>I can do it.</span>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-top"><LangToggle /></div>
        <div className="card auth-card">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }} data-testid="tab-login">{t('auth.login')}</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }} data-testid="tab-register">{t('auth.register')}</button>
          </div>
          <form onSubmit={submit} className="form" noValidate>
            {mode === 'register' && (
              <label className="field"><span>{t('auth.name')}</span>
                <input name="name" value={form.name} onChange={set('name')} autoComplete="name" required minLength={2} maxLength={60} />
              </label>
            )}
            <label className="field"><span>{t('auth.email')}</span>
              <input name="email" type="email" dir="ltr" value={form.email} onChange={set('email')} autoComplete="email" required />
            </label>
            <label className="field"><span>{t('auth.password')}</span>
              <input name="password" type="password" dir="ltr" value={form.password} onChange={set('password')}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8} />
              {mode === 'register' && <small className="hint">{t('auth.passwordHint')}</small>}
            </label>
            {error && <div className="alert alert-error" role="alert" data-testid="auth-error">{error}</div>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="auth-submit">
              {busy ? '…' : mode === 'login' ? t('auth.submitLogin') : t('auth.submitRegister')}
            </button>
          </form>
          <p className="switch-mode">
            {mode === 'login' ? t('auth.noAccount') : t('auth.haveAccount')}{' '}
            <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? t('auth.register') : t('auth.login')}
            </button>
          </p>
        </div>
      </section>
    </div>
  );
}
