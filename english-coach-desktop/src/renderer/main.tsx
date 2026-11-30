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
import { AuthProvider, useAuth } from './lib/auth';
import LoginPage from './pages/LoginPage';
import PlacementPage from './pages/PlacementPage';
import LessonsPage from './pages/LessonsPage';
import LessonPage from './pages/LessonPage';
import WordsPage from './pages/WordsPage';
import LearnSetPage from './pages/LearnSetPage';
import WordReviewPage from './pages/WordReviewPage';
import NotebookPage from './pages/NotebookPage';
import VideosPage from './pages/VideosPage';
import VideoPage from './pages/VideoPage';
import TutorPage from './pages/TutorPage';
import TutorSessionPage from './pages/TutorSessionPage';
import ExamsPage from './pages/ExamsPage';
import ExamPage from './pages/ExamPage';
import ExamReviewPage from './pages/ExamReviewPage';
import ProgressPage from './pages/ProgressPage';
import CareerPage from './pages/CareerPage';
import CareerTrackPage from './pages/CareerTrackPage';
import CareerUnitPage from './pages/CareerUnitPage';
import Shell from './components/Shell';
import HomePage from './pages/HomePage';
import SettingsPage from './pages/SettingsPage';

function NoBridge() {
  return <div className="boot"><p>This interface only runs inside the English Coach desktop program.<br />هذه الواجهة تعمل داخل برنامج سطح المكتب فقط.</p></div>;
}

/** Logged out → sign-in screen; logged in → the program. */
function Gate() {
  const { session, loading } = useAuth();
  if (loading) return <div className="boot"><div className="spinner" /></div>;
  if (!session) return <LoginPage />;
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/placement" element={<PlacementPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/lessons" element={<LessonsPage />} />
        <Route path="/exams" element={<ExamsPage />} />
        <Route path="/exams/review/:id" element={<ExamReviewPage />} />
        <Route path="/exams/:id" element={<ExamPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/career" element={<CareerPage />} />
        <Route path="/career/tracks/:id" element={<CareerTrackPage />} />
        <Route path="/career/units/:id" element={<CareerUnitPage />} />
        <Route path="/tutor" element={<TutorPage />} />
        <Route path="/tutor/:id" element={<TutorSessionPage />} />
        <Route path="/videos" element={<VideosPage />} />
        <Route path="/videos/:id" element={<VideoPage />} />
        <Route path="/words" element={<WordsPage />} />
        <Route path="/words/learn" element={<LearnSetPage />} />
        <Route path="/words/review" element={<WordReviewPage />} />
        <Route path="/words/notebook" element={<NotebookPage />} />
        <Route path="/lessons/:day" element={<LessonPage key={location.hash} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.coach ? (
      <SettingsProvider>
        <AuthProvider>
          <HashRouter>
            <Gate />
          </HashRouter>
        </AuthProvider>
      </SettingsProvider>
    ) : <NoBridge />}
  </StrictMode>,
);
