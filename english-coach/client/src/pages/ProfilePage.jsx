import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useAuth } from '../AuthContext.jsx';

const GOALS = ['fluent_speaking', 'work', 'travel', 'study', 'exams'];
const SELF = ['absolute_beginner', 'beginner', 'intermediate', 'advanced'];

export default function ProfilePage() {
  const { t, pick, fmt, setLang, lang } = useI18n();
  const { refresh } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('GET', '/api/profile').then((d) => {
      setData(d);
      setForm({ name: d.user.name, ...d.profile });
    }).catch((e) => setMsg({ type: 'error', text: t(`errors.${e.code}`) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return msg ? <div className="alert alert-error">{msg.text}</div> : <div className="center-block"><div className="spinner" /></div>;

  const set = (k, num) => (e) => setForm((f) => ({ ...f, [k]: num ? Number(e.target.value) : e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const { name, goal, dailyMinutes, field, uiLanguage, nativeLanguage, selfLevel } = form;
      await api('PUT', '/api/profile', { name, goal, dailyMinutes, field, uiLanguage, nativeLanguage, selfLevel });
      if (uiLanguage !== lang) setLang(uiLanguage);
      await refresh();
      setMsg({ type: 'success', text: STR_SAVED(uiLanguage) });
    } catch (err) {
      setMsg({ type: 'error', text: t(`errors.${err.code}`) });
    } finally { setBusy(false); }
  };
  // After switching language the message should be in the new language.
  const STR_SAVED = (l) => (l === 'ar' ? 'تم الحفظ ✓' : 'Saved ✓');

  const pr = data.placement;
  return (
    <div className="page narrow">
      <h1 className="page-title">{t('profile.title')}</h1>
      <div className="card profile-head">
        <span className="avatar avatar-lg">{form.name?.[0]?.toUpperCase()}</span>
        <div>
          <h2>{data.user.name}</h2>
          <p className="muted" dir="ltr">{data.user.email}</p>
          <small className="muted">{t('profile.memberSince')} {new Date(data.user.created_at.replace(' ', 'T') + 'Z').toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US')}</small>
        </div>
      </div>

      <div className="card" data-testid="profile-placement">
        <h3 className="section-title">{t('profile.placement')}</h3>
        {pr ? (
          <p><span className="chip">{pr.levelInfo.cefr}</span> <strong>{pick(pr.levelInfo)}</strong> — {fmt(pr.score)}/{fmt(pr.maxScore)}{' '}
            <Link to="/placement" className="link">{t('placement.retake')}</Link></p>
        ) : (
          <p>{t('profile.none')} — <Link to="/placement" className="link">{t('dash.startPlacement')}</Link></p>
        )}
      </div>

      <form className="card form" onSubmit={save} data-testid="profile-form">
        <div className="grid-2">
          <label className="field"><span>{t('profile.name')}</span>
            <input name="name" value={form.name} onChange={set('name')} required minLength={2} maxLength={60} /></label>
          <label className="field"><span>{t('profile.nativeLanguage')}</span>
            <select name="nativeLanguage" value={form.nativeLanguage} onChange={set('nativeLanguage')}>
              <option value="ar">{t('profile.languages.ar')}</option><option value="other">Other / أخرى</option>
            </select></label>
          <label className="field"><span>{t('profile.goal')}</span>
            <select name="goal" value={form.goal} onChange={set('goal')}>
              {GOALS.map((g) => <option key={g} value={g}>{t(`profile.goals.${g}`)}</option>)}
            </select></label>
          <label className="field"><span>{t('profile.dailyMinutes')}</span>
            <input name="dailyMinutes" type="number" min={10} max={240} step={5} value={form.dailyMinutes} onChange={set('dailyMinutes', true)} /></label>
          <label className="field"><span>{t('profile.selfLevel')}</span>
            <select name="selfLevel" value={form.selfLevel} onChange={set('selfLevel')}>
              {SELF.map((g) => <option key={g} value={g}>{t(`profile.selfLevels.${g}`)}</option>)}
            </select></label>
          <label className="field"><span>{t('profile.uiLanguage')}</span>
            <select name="uiLanguage" value={form.uiLanguage} onChange={set('uiLanguage')}>
              <option value="ar">العربية</option><option value="en">English</option>
            </select></label>
          <label className="field span-2"><span>{t('profile.field')}</span>
            <input name="field" value={form.field} onChange={set('field')} placeholder={t('profile.fieldPlaceholder')} maxLength={80} /></label>
        </div>
        {msg && <div className={`alert alert-${msg.type}`} role="status" data-testid="profile-msg">{msg.text}</div>}
        <p className="hint small">💼 {t('profile.careerLink')} <Link to="/career" className="link">{t('profile.careerOpen')}</Link></p>
        <button className="btn btn-primary btn-lg" disabled={busy} data-testid="profile-save">{t('profile.save')}</button>
      </form>
      <Security />
    </div>
  );
}

function Security() {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [del, setDel] = useState('');
  const [msg, setMsg] = useState(null);
  const change = async (e) => {
    e.preventDefault(); setMsg(null);
    try { await api('POST', '/api/auth/password', pw); setPw({ current: '', next: '' }); setMsg({ type: 'success', text: t('profile.passwordChanged') }); } catch (err) { setMsg({ type: 'error', text: t(`errors.${err.code}`) }); }
  };
  const remove = async (e) => {
    e.preventDefault(); setMsg(null);
    if (!window.confirm(t('profile.deleteConfirm'))) return;
    try { await api('POST', '/api/auth/delete-account', { password: del }); await refresh(); nav('/login'); } catch (err) { setMsg({ type: 'error', text: t(`errors.${err.code}`) }); }
  };
  return (
    <section className="card" data-testid="security">
      <h3 className="section-title">🔒 {t('profile.security')}</h3>
      <p className="hint">{t('profile.securityHint')}</p>
      <form className="form" onSubmit={change} data-testid="password-form">
        <h4>{t('profile.changePassword')}</h4>
        <div className="grid-2">
          <label className="field"><span>{t('profile.currentPassword')}</span>
            <input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required dir="ltr" /></label>
          <label className="field"><span>{t('profile.newPassword')}</span>
            <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required dir="ltr" /></label>
        </div>
        <button className="btn btn-ghost" data-testid="password-save">{t('profile.changePassword')}</button>
      </form>
      {msg && <div className={`alert alert-${msg.type} mt`} role="status" data-testid="security-msg">{msg.text}</div>}
      <form className="form danger-zone" onSubmit={remove}>
        <h4>{t('profile.deleteAccount')}</h4>
        <p className="muted small">{t('profile.deleteHint')}</p>
        <label className="field"><span>{t('auth.password')}</span>
          <input type="password" autoComplete="current-password" value={del} onChange={(e) => setDel(e.target.value)} required dir="ltr" /></label>
        <button className="btn btn-danger" data-testid="delete-account">{t('profile.deleteBtn')}</button>
      </form>
    </section>
  );
}
