import React from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { Badge } from '@/components/common/Badge';

export const AdminLayout: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/" className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-indigo-500 animate-pulse"></span>
              Scoreboard <span className="text-indigo-400">Admin</span>
            </Link>
            <Badge variant="info">Superadmin</Badge>
          </div>

          <nav className="flex items-center gap-2">
            <NavLink
              to="/admin"
              end
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`
              }
            >
              Control de Puntos
            </NavLink>
            <NavLink
              to="/admin/settings"
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`
              }
            >
              Configuración
            </NavLink>
            <Link
              to="/display"
              target="_blank"
              rel="noreferrer"
              className="ml-4 px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors border border-slate-700 flex items-center gap-1.5"
            >
              Abrir Proyección ↗
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-800/80 py-4 text-center text-xs text-slate-500">
        Scoreboard Juvenil &bull; Sistema de Puntuación en Tiempo Real &bull; Versión 0.1.0
      </footer>
    </div>
  );
};
