import React from 'react';
import { Outlet } from 'react-router-dom';

export const DisplayLayout: React.FC = () => {
  return (
    <div className="fixed inset-0 h-screen w-screen select-none overflow-hidden bg-bg text-ink">
      {/* Fondo ambiental sobrio con la paleta oficial */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-32 -top-32 h-[38vw] w-[38vw] rounded-full bg-azulgris/10 blur-[120px]" />
        <div className="absolute -right-32 top-1/3 h-[34vw] w-[34vw] rounded-full bg-arena/10 blur-[130px]" />
        <div className="absolute -bottom-40 left-1/4 h-[34vw] w-[34vw] rounded-full bg-salvia/10 blur-[130px]" />
      </div>

      <main className="relative z-10 flex h-full w-full flex-col overflow-hidden p-[clamp(0.55rem,1.4vw,1.9rem)]">
        <Outlet />
      </main>
    </div>
  );
};
