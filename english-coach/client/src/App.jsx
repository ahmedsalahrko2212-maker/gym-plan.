import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { useI18n } from './i18n/I18nContext.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import PlacementPage from './pages/PlacementPage.jsx';
import CoursePage from './pages/CoursePage.jsx';
import DailyLessonPage from './pages/DailyLessonPage.jsx';
import WordsHomePage from './pages/WordsHomePage.jsx';
import LearnSetPage from './pages/LearnSetPage.jsx';
import ReviewPage from './pages/ReviewPage.jsx';
import NotebookPage from './pages/NotebookPage.jsx';
import VideosPage from './pages/VideosPage.jsx';
import VideoPage from './pages/VideoPage.jsx';
import TutorPage from './pages/TutorPage.jsx';
import TutorSessionPage from './pages/TutorSessionPage.jsx';
import ExamsPage from './pages/ExamsPage.jsx';
import ExamPage from './pages/ExamPage.jsx';
import ExamReviewPage from './pages/ExamReviewPage.jsx';
import CareerPage from './pages/CareerPage.jsx';
import CareerTrackPage from './pages/CareerTrackPage.jsx';
import CareerUnitPage from './pages/CareerUnitPage.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const loc = useLocation();
  if (loading) return <div className="center-screen"><div className="spinner" aria-label={t('loading')} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <Layout>{children}</Layout>;
}

export default function App() {
  const { user, loading } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={!loading && user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
      <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
      <Route path="/placement" element={<Protected><PlacementPage /></Protected>} />
      <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
      <Route path="/lesson" element={<Protected><CoursePage /></Protected>} />
      <Route path="/lesson/:day" element={<Protected><DailyLessonPage /></Protected>} />
      <Route path="/words" element={<Protected><WordsHomePage /></Protected>} />
      <Route path="/words/learn" element={<Protected><LearnSetPage /></Protected>} />
      <Route path="/words/review" element={<Protected><ReviewPage /></Protected>} />
      <Route path="/words/notebook" element={<Protected><NotebookPage /></Protected>} />
      <Route path="/videos" element={<Protected><VideosPage /></Protected>} />
      <Route path="/videos/:id" element={<Protected><VideoPage /></Protected>} />
      <Route path="/tutor" element={<Protected><TutorPage /></Protected>} />
      <Route path="/tutor/:id" element={<Protected><TutorSessionPage /></Protected>} />
      <Route path="/exams" element={<Protected><ExamsPage /></Protected>} />
      <Route path="/exams/review/:id" element={<Protected><ExamReviewPage /></Protected>} />
      <Route path="/exams/:id" element={<Protected><ExamPage /></Protected>} />
      <Route path="/career" element={<Protected><CareerPage /></Protected>} />
      <Route path="/career/tracks/:id" element={<Protected><CareerTrackPage /></Protected>} />
      <Route path="/career/units/:id" element={<Protected><CareerUnitPage /></Protected>} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
