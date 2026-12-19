import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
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
  ScoreboardDisplayPage,
  CeremonyDisplayPage,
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
            <Route path="history" element={<AdminHistoryPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
            <Route path="ceremony" element={<AdminCeremonyPage />} />
            <Route path="status" element={<AdminSystemPage />} />
          </Route>

          {/* Projection / Display Routes (public for OBS) */}
          <Route path="/display" element={<DisplayLayout />}>
            <Route index element={<ScoreboardDisplayPage />} />
            <Route path="ceremony" element={<CeremonyDisplayPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;

