import { useI18n } from '../i18n/I18nContext.jsx';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';

export default function LangToggle({ className = '' }) {
  const { lang, setLang, t } = useI18n();
  const { user } = useAuth();
  const toggle = () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    if (user) api('PUT', '/api/profile', { uiLanguage: next }).catch(() => {});
  };
  return (
    <button type="button" className={`btn btn-ghost lang-toggle ${className}`} onClick={toggle} data-testid="lang-toggle">
      <span aria-hidden>🌐</span> {t('langToggle')}
    </button>
  );
}
