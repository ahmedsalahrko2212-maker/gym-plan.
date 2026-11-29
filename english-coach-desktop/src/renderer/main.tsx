import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './styles.css';
import { SettingsProvider } from './lib/settings';
import Shell from './components/Shell';
import HomePage from './pages/HomePage';
import SettingsPage from './pages/SettingsPage';

function NoBridge() {
  return <div className="boot"><p>This interface only runs inside the English Coach desktop program.<br />هذه الواجهة تعمل داخل برنامج سطح المكتب فقط.</p></div>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.coach ? (
      <SettingsProvider>
        <HashRouter>
          <Shell>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Shell>
        </HashRouter>
      </SettingsProvider>
    ) : <NoBridge />}
  </StrictMode>,
);
