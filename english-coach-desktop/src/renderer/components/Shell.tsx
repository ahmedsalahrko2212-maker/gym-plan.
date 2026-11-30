import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useApp } from '../lib/settings';
import { useAuth } from '../lib/auth';
import Icon, { type IconName } from './Icon';

/**
 * Desktop layout: fixed sidebar (start side: right in Arabic, left in English) + scrolling content.
 * Sections that are not built yet are shown locked with the phase that builds them — they are not clickable.
 */
const NAV: { key: string; to: string; icon: IconName; phase: number }[] = [
  { key: 'home', to: '/', icon: 'home', phase: 0 },
  { key: 'lessons', to: '/lessons', icon: 'book', phase: 2 },
  { key: 'words', to: '/words', icon: 'words', phase: 3 },
  { key: 'videos', to: '/videos', icon: 'film', phase: 4 },
  { key: 'tutor', to: '/tutor', icon: 'mic', phase: 5 },
  { key: 'exams', to: '/exams', icon: 'test', phase: 6 },
  { key: 'progress', to: '/progress', icon: 'chart', phase: 6 },
  { key: 'career', to: '/career', icon: 'briefcase', phase: 7 },
];
export const BUILT_PHASE = 5;

export default function Shell({ children }: { children: ReactNode }) {
  const { t, settings, update, saveState } = useApp();
  const { session, logout } = useAuth();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">En</span>
          <div className="brand-text"><strong>{t('appName')}</strong><small>{t('appTagline')}</small></div>
        </div>
        <nav className="side-nav" aria-label="main">
          {NAV.map((n) => (n.phase <= BUILT_PHASE ? (
            <NavLink key={n.key} to={n.to} end={n.to === '/'} className="side-link" data-testid={`nav-${n.key}`}>
              <Icon name={n.icon} /><span>{t(`nav.${n.key}`)}</span>
            </NavLink>
          ) : (
            <span key={n.key} className="side-link locked" aria-disabled="true" title={t('nav.soon', { n: n.phase })} data-testid={`nav-${n.key}`}>
              <Icon name={n.icon} /><span className="side-label">{t(`nav.${n.key}`)}</span><small className="phase-tag">{t('nav.phase', { n: n.phase })}</small>
            </span>
          )))}
        </nav>
        <div className="side-bottom">
          {session && (
            <div className="user-chip" data-testid="user-chip">
              <span className="avatar">{session.user.name.trim()[0]?.toUpperCase()}</span>
              <span className="user-name">{session.user.name}</span>
              <button type="button" className="icon-btn" onClick={logout} title={t('auth.logout')} aria-label={t('auth.logout')} data-testid="logout"><Icon name="logout" size={18} /></button>
            </div>
          )}
          <NavLink to="/settings" className="side-link" data-testid="nav-settings"><Icon name="settings" /><span>{t('nav.settings')}</span></NavLink>
          <button type="button" className="lang-btn" onClick={() => update({ language: settings.language === 'ar' ? 'en' : 'ar' })} data-testid="lang-toggle">
            <Icon name="globe" size={18} /> {settings.language === 'ar' ? 'English' : 'العربية'}
          </button>
          <div className={`save-state ${saveState}`} role="status" aria-live="polite" data-testid="save-state">
            {saveState === 'saving' ? t('saving') : saveState === 'saved' ? `✓ ${t('saved')}` : ''}
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
