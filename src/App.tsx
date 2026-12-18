import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '@/contexts';
import { AdminLayout, DisplayLayout } from '@/layouts';
import {
  HomePage,
  NotFoundPage,
  AdminDashboardPage,
  AdminHistoryPage,
  AdminSettingsPage,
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

          {/* Administrative Routes */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="history" element={<AdminHistoryPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>

          {/* Projection / Display Routes */}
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

