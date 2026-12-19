import React from 'react';
import { Outlet } from 'react-router-dom';

export const DisplayLayout: React.FC = () => {
  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050816] text-white select-none overflow-hidden">
      {/* Fondo ambiental para proyección */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-40 w-[42vw] h-[42vw] rounded-full bg-indigo-900/25 blur-[120px]" />
        <div className="absolute top-1/3 -right-40 w-[38vw] h-[38vw] rounded-full bg-purple-900/20 blur-[140px]" />
        <div className="absolute -bottom-48 left-1/4 w-[40vw] h-[40vw] rounded-full bg-pink-900/15 blur-[130px]" />
      </div>

      <main className="relative z-10 w-full h-full p-[clamp(0.75rem,1.7vw,2.35rem)] flex flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
};
