import React from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { motion } from 'framer-motion';

export const DisplayLayout: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col overflow-hidden select-none">
      <header className="h-16 px-8 border-b border-slate-900 bg-slate-950/80 backdrop-blur flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.8)]"></span>
          <h1 className="text-xl font-extrabold tracking-wider uppercase bg-gradient-to-r from-white via-slate-200 to-indigo-300 bg-clip-text text-transparent">
            Scoreboard Juvenil &bull; En Vivo
          </h1>
        </div>

        <nav className="flex items-center gap-4">
          <NavLink
            to="/display"
            end
            className={({ isActive }) =>
              `text-sm font-semibold tracking-wide uppercase transition-colors px-3 py-1 rounded-md ${
                isActive ? 'text-indigo-400 bg-indigo-950/40' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            Posiciones
          </NavLink>
          <NavLink
            to="/display/ceremony"
            className={({ isActive }) =>
              `text-sm font-semibold tracking-wide uppercase transition-colors px-3 py-1 rounded-md ${
                isActive ? 'text-amber-400 bg-amber-950/40' : 'text-slate-400 hover:text-slate-200'
              }`
            }
          >
            Ceremonia
          </NavLink>
          <Link
            to="/admin"
            className="text-xs text-slate-600 hover:text-slate-400 transition-colors ml-4"
          >
            Panel Admin
          </Link>
        </nav>
      </header>

      <motion.main
        className="flex-1 p-8 flex flex-col justify-center items-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      >
        <Outlet />
      </motion.main>
    </div>
  );
};
