import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';
import LangToggle from './LangToggle.jsx';
import Icon from './Icon.jsx';

export default function Layout({ children }) {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const items = [
    { to: '/dashboard', icon: 'home', label: t('nav.dashboard') },
    { to: '/lesson', icon: 'book', label: t('nav.lesson') },
    { to: '/tutor', icon: 'mic', label: t('tutor.nav') },
    { to: '/words', icon: 'words', label: t('words.nav') },
    { to: '/videos', icon: 'film', label: t('videos.nav') },
    { to: '/career', icon: 'briefcase', label: t('career.nav') },
    { to: '/exams', icon: 'chart', label: t('exams.nav') },
    { to: '/placement', icon: 'test', label: t('nav.placement') },
    { to: '/profile', icon: 'user', label: t('nav.profile') },
  ];
  const doLogout = async () => { await logout(); nav('/login'); };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/dashboard" className="brand">
            <span className="brand-mark">En</span>
            <span className="brand-name">{t('appName')}</span>
          </NavLink>
          <nav className="topnav" aria-label="main">
            {items.filter((i) => i.to !== '/profile' && i.to !== '/placement').map((i) => (
              <NavLink key={i.to} to={i.to} className="topnav-link"><Icon name={i.icon} size={18} />{i.label}</NavLink>
            ))}
          </nav>
          <div className="topbar-actions">
            <LangToggle />
            <NavLink to="/profile" className="avatar" title={user?.name} aria-label={t('nav.profile')} data-testid="avatar-link">{user?.name?.[0]?.toUpperCase()}</NavLink>
            <button type="button" className="btn btn-ghost icon-only" onClick={doLogout} title={t('nav.logout')} aria-label={t('nav.logout')} data-testid="logout">
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </header>
      <main className="content">{children}</main>
      <nav className="bottomnav" aria-label="mobile">
        {items.filter((i) => !['/placement', '/profile', '/videos'].includes(i.to)).map((i) => (
          <NavLink key={i.to} to={i.to} className="bottomnav-link"><Icon name={i.icon} size={22} /><span>{i.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
