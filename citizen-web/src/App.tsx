import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { AuthPage } from './pages/AuthPage';
import { ComplaintDetailPage } from './pages/ComplaintDetailPage';
import { HomePage } from './pages/HomePage';
import { MyComplaintsPage } from './pages/MyComplaintsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SubmitComplaintPage } from './pages/SubmitComplaintPage';
import { VoiceEvidenceUploadPage } from './pages/VoiceEvidenceUploadPage';
import { VoiceHelplinePage } from './pages/VoiceHelplinePage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-2 text-sm font-semibold text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
        {t('restoringSession')}
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}

function AppShell() {
  const { t } = useLanguage();
  return (
    <BrowserRouter>
      <div className="flex min-h-screen flex-col bg-[#F2F6F7]">
        <Navbar />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route
              path="/submit"
              element={
                <ProtectedRoute>
                  <SubmitComplaintPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-complaints"
              element={
                <ProtectedRoute>
                  <MyComplaintsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/complaints/:id"
              element={
                <ProtectedRoute>
                  <ComplaintDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route path="/voice-helpline" element={<VoiceHelplinePage />} />
            <Route path="/evidence-upload/:ticketNo" element={<VoiceEvidenceUploadPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="border-t border-[#DCE6E9] bg-white py-5 text-center text-xs text-slate-500">
          {t('footerText')}
        </footer>
      </div>
    </BrowserRouter>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <NotificationsProvider>
          <AppShell />
        </NotificationsProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
