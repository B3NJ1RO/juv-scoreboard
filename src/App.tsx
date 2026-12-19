import React from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '@/contexts';
import { AdminLayout, DisplayLayout } from '@/layouts';
import { ProtectedRoute } from '@/components/auth';
import {
  HomePage,
  LoginPage,
  NotFoundPage,
  AdminDashboardPage,
  AdminHistoryPage,
  AdminSettingsPage,
  AdminSystemPage,
  AdminCeremonyPage,
  AdminControlPage,
  AdminUsersPage,
  AdminAccessPage,
  ScoreboardDisplayPage,
} from '@/pages';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Landing Portal */}
          <Route path="/" element={<HomePage />} />

          {/* Authentication */}
          <Route path="/login" element={<LoginPage />} />

          {/* Administrative Routes (protected when Supabase is configured) */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="control"
              element={
                <ProtectedRoute allowedRoles={['Admin', 'Superadmin']}>
                  <AdminControlPage />
                </ProtectedRoute>
              }
            />
            <Route path="history" element={<AdminHistoryPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
            <Route path="ceremony" element={<AdminCeremonyPage />} />
            <Route
              path="users"
              element={
                <ProtectedRoute allowedRoles={['Superadmin']}>
                  <AdminUsersPage />
                </ProtectedRoute>
              }
            />
            <Route path="access" element={<AdminAccessPage />} />
            <Route path="status" element={<AdminSystemPage />} />
          </Route>

          {/* Projection / Display Routes (public for OBS) */}
          <Route path="/display" element={<DisplayLayout />}>
            <Route index element={<ScoreboardDisplayPage />} />
            <Route path="ceremony" element={<Navigate to="/display" replace />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
