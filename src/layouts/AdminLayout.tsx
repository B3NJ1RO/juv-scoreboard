import React, { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import type { UserRole } from '@/types';
import { USER_ROLES } from '@/utils';
import { Badge } from '@/components/common/Badge';

export const AdminLayout: React.FC = () => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('Superadmin');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const navLinks = [
    { to: '/admin', label: 'Control de Puntos', end: true, icon: '⚡' },
    { to: '/admin/history', label: 'Historial & Auditoría', end: false, icon: '📜' },
    { to: '/admin/settings', label: 'Configuración de Grupos', end: false, icon: '⚙️' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Logo & System Name */}
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-lg sm:text-xl font-black tracking-tight text-white flex items-center gap-2.5 group"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 p-0.5 shadow-md">
                <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-sm">
                  ⚡
                </div>
              </div>
              <span>
                Scoreboard <span className="text-indigo-400 group-hover:text-indigo-300 transition-colors">Admin</span>
              </span>
            </Link>

            {/* Role indicator selector (mocked for visualization) */}
            <div className="hidden sm:flex items-center gap-1.5 ml-2">
              <span className="text-xs text-slate-400">Rol:</span>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="bg-slate-800 text-indigo-300 border border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                title="Simular visualización por rol"
              >
                {USER_ROLES.map((role) => (
                  <option key={role} value={role} className="bg-slate-900 text-white">
                    {role}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1.5">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                  }`
                }
              >
                <span>{link.icon}</span>
                <span>{link.label}</span>
              </NavLink>
            ))}

            {/* Popout OBS Projector Screen link */}
            <Link
              to="/display"
              target="_blank"
              rel="noreferrer"
              className="ml-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800/90 text-indigo-300 hover:bg-indigo-950 hover:text-indigo-200 border border-slate-700 hover:border-indigo-600/50 transition-all flex items-center gap-1.5 shadow-sm"
              title="Abre la pantalla de proyección para OBS en una nueva ventana"
            >
              <span>📺</span>
              <span>Abrir Proyección OBS ↗</span>
            </Link>
          </nav>

          {/* Mobile hamburger button */}
          <div className="flex md:hidden items-center gap-2">
            <Link
              to="/display"
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg text-xs bg-slate-800 text-indigo-400 border border-slate-700"
            >
              📺 OBS ↗
            </Link>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Abrir menú de navegación"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-800 px-4 py-3 bg-slate-900/95 space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-xs text-slate-400">Rol activo:</span>
              <Badge variant="info">{selectedRole}</Badge>
            </div>
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded-lg text-sm font-semibold ${
                    isActive
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`
                }
              >
                <span className="mr-2">{link.icon}</span>
                {link.label}
              </NavLink>
            ))}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-4 px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
          <span>Servidor Local Operativo</span>
          <span className="text-slate-700">&bull;</span>
          <span>Ruta actual: <code className="text-slate-400">{location.pathname}</code></span>
        </div>
        <div>
          Scoreboard Juvenil &bull; Etapa 2: Layouts &amp; Navegación
        </div>
      </footer>
    </div>
  );
};
