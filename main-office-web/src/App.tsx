import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { CommandLayout } from './components/CommandLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { ComplaintsQueuePage } from './pages/ComplaintsQueuePage';
import { ComplaintTriagePage } from './pages/ComplaintTriagePage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { StaffManagementPage } from './pages/StaffManagementPage';

function CommandProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2.5 bg-slate-50 text-sm font-semibold text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-command-600" />
        Verifying Main Office command session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <CommandLayout>{children}</CommandLayout>;
}

export function App() {
  return (
    <AuthProvider>
      <NotificationsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <CommandProtectedRoute>
                  <DashboardPage />
                </CommandProtectedRoute>
              }
            />
            <Route
              path="/complaints"
              element={
                <CommandProtectedRoute>
                  <ComplaintsQueuePage />
                </CommandProtectedRoute>
              }
            />
            <Route
              path="/complaints/:id"
              element={
                <CommandProtectedRoute>
                  <ComplaintTriagePage />
                </CommandProtectedRoute>
              }
            />
            <Route
              path="/staff"
              element={
                <CommandProtectedRoute>
                  <StaffManagementPage />
                </CommandProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </NotificationsProvider>
    </AuthProvider>
  );
}

export default App;
