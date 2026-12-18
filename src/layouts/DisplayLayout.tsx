import React from 'react';
import { Outlet } from 'react-router-dom';

export const DisplayLayout: React.FC = () => {
  return (
    <div className="min-h-screen w-full bg-slate-950 text-white select-none overflow-x-hidden flex flex-col justify-between">
      {/* Background ambient lighting for projector */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-indigo-900/20 blur-[120px]" />
        <div className="absolute top-1/2 -right-40 w-96 h-96 rounded-full bg-purple-900/15 blur-[140px]" />
        <div className="absolute -bottom-40 left-1/3 w-96 h-96 rounded-full bg-pink-900/15 blur-[120px]" />
      </div>

      {/* Main Display Canvas */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto p-4 sm:p-8 flex flex-col justify-between">
        <Outlet />
      </main>
    </div>
  );
};
