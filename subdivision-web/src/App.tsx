import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { FieldLayout } from './components/FieldLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { LoginPage } from './pages/LoginPage';
import { TaskExecutionPage } from './pages/TaskExecutionPage';
import { WorkOrderQueuePage } from './pages/WorkOrderQueuePage';

function FieldProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2.5 bg-slate-50 text-sm font-semibold text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-field-600" />
        Verifying field operations session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <FieldLayout>{children}</FieldLayout>;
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
                <FieldProtectedRoute>
                  <WorkOrderQueuePage />
                </FieldProtectedRoute>
              }
            />
            <Route
              path="/tasks/:id"
              element={
                <FieldProtectedRoute>
                  <TaskExecutionPage />
                </FieldProtectedRoute>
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
