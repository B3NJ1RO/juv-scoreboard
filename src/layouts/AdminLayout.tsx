import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { UserRole } from '@/types';
import { USER_ROLES } from '@/utils';
import { Badge } from '@/components/common/Badge';
import { InstallPwaButton } from '@/components/common/InstallPwaButton';
import { OfflineSyncStatus } from '@/components/admin/OfflineSyncStatus';
import { useAuth, useOfflineSync } from '@/hooks';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  end?: boolean;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Control de Puntos', icon: '⚡', end: true },
  {
    to: '/admin/control',
    label: 'Control Móvil',
    icon: '📱',
    roles: ['Admin', 'Superadmin'],
  },
  { to: '/admin/history', label: 'Historial & Auditoría', icon: '📜' },
  { to: '/admin/settings', label: 'Configuración de Grupos', icon: '⚙️' },
  { to: '/admin/ceremony', label: 'Resultados & Ceremonia', icon: '🏆' },
  {
    to: '/admin/tutti-frutti',
    label: 'Tutti Frutti',
    icon: '🎉',
    roles: ['Admin', 'Helper', 'Superadmin'],
  },
  {
    to: '/admin/users',
    label: 'Usuarios y Roles',
    icon: '👥',
    roles: ['Superadmin'],
  },
  { to: '/admin/access', label: 'QR y Acceso Público', icon: '🔗' },
  { to: '/admin/status', label: 'Sistema', icon: '🛰️' },
];

export const AdminLayout: React.FC = () => {
  const { role, user, isConfigured, setSimulatedRole, signOut } = useAuth();
  const { isOnline, syncState } = useOfflineSync();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  const navLinks = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.includes(role)
  );

  const email = user?.email || (isConfigured ? 'Sin correo' : 'operador@demo.local');

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const renderNav = () => (
    <nav aria-label="Navegación administrativa" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {navLinks.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              isActive
                ? 'bg-arena text-bg shadow-sm'
                : 'text-muted hover:bg-surface-2 hover:text-ink'
            }`
          }
        >
          <span aria-hidden="true" className="text-base">
            {link.icon}
          </span>
          <span className="min-w-0 truncate">{link.label}</span>
        </NavLink>
      ))}

      <div className="pt-3">
        <Link
          to="/display"
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold text-azulgris hover:border-arena/50 hover:text-arena"
          title="Abre la pantalla de proyección para OBS en una nueva ventana"
        >
          <span aria-hidden="true">📺</span>
          <span>Abrir proyección ↗</span>
        </Link>
      </div>
    </nav>
  );

  const renderSidebarFooter = () => (
    <div className="shrink-0 space-y-3 border-t border-line px-4 py-4 text-xs text-muted">
      {!isConfigured ? (
        <div>
          <label htmlFor="demo-role-select" className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
            Rol simulado (demo)
          </label>
          <select
            id="demo-role-select"
            value={role}
            onChange={(event) =>
              setSimulatedRole(event.target.value as UserRole)
            }
            className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-arena/60"
            title="Simular visualización por rol (modo demo)"
          >
            {USER_ROLES.map((roleName) => (
              <option key={roleName} value={roleName}>
                {roleName}
              </option>
            ))}
          </select>
        </div>
      ) : isOnline ? (
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-salvia shadow-[0_0_6px_rgba(148,149,135,0.8)]" />
          <span>
            {syncState.queuedCount > 0
              ? `En línea · ${syncState.queuedCount} pendiente(s)`
              : 'Supabase conectado'}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-arena" />
          <span>Sin conexión · caché local</span>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-muted/80">
        Scoreboard Juvenil · Etapa 8
        <br />
        PWA offline, sincronización segura y auditoría.
      </p>
    </div>
  );

  return (
    <div className="flex min-h-dvh w-full overflow-x-hidden bg-bg text-ink">
      {/* Sidebar fija en escritorio */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-arena text-lg font-black text-bg shadow-md">
            🏆
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-black tracking-tight text-ink">
              Scoreboard Admin
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-arena">
              Juvenil
            </p>
          </div>
        </div>
        {renderNav()}
        {renderSidebarFooter()}
      </aside>

      {/* Drawer móvil */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-bg/80 backdrop-blur-sm"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Menú administrativo"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="fixed inset-y-0 left-0 z-10 flex w-[min(20rem,86vw)] max-w-full flex-col border-r border-line bg-surface shadow-2xl"
            >
              <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-arena text-lg font-black text-bg">
                    🏆
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-ink">
                      Scoreboard Admin
                    </p>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-arena">
                      Juvenil
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted hover:bg-surface-2 hover:text-ink"
                  aria-label="Cerrar menú"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {renderNav()}
              {renderSidebarFooter()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Columna de contenido */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col lg:pl-72">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
          <div className="flex min-h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted hover:bg-surface-2 hover:text-ink lg:hidden"
                aria-label="Abrir menú de navegación"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>

              <Link
                to="/admin"
                className="flex min-w-0 items-center gap-2.5 rounded-xl py-1 text-ink"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-arena/40 bg-arena/15 text-base">
                  🏆
                </span>
                <span className="min-w-0 truncate text-sm font-black tracking-tight text-ink sm:text-base">
                  Scoreboard Admin
                </span>
              </Link>
            </div>

            {/* Escritorio: correo, rol y salir */}
            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <span
                className="max-w-[16rem] truncate text-xs text-muted"
                title={email}
              >
                {email}
              </span>
              <Badge variant="info">{role}</Badge>
              <InstallPwaButton />
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink transition-colors hover:bg-line"
                title="Cerrar sesión"
              >
                Salir
              </button>
            </div>
          </div>

          {/* Móvil: correo, rol y salir en segunda línea compacta */}
          <div className="flex items-center justify-between gap-2 border-t border-line/70 px-3 py-2 md:hidden">
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted" title={email}>
              {email}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="info">{role}</Badge>
              <InstallPwaButton />
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-line"
                title="Cerrar sesión"
              >
                Salir
              </button>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-3 py-5 sm:px-6 sm:py-7">
          <div className="mx-auto w-full min-w-0 max-w-[1440px]">
            <OfflineSyncStatus />
            {!isConfigured && (
              <div className="mb-5 flex flex-col gap-2 rounded-xl border border-arena/45 bg-arena/10 p-3 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
                <span>
                  <strong className="text-ink">Modo demo:</strong> Supabase no está
                  configurado; los datos se guardan solo en este navegador.
                </span>
                <Link
                  to="/login"
                  className="shrink-0 font-semibold text-arena hover:text-ink"
                >
                  Ver cómo conectar Supabase →
                </Link>
              </div>
            )}
            <Outlet />
          </div>
        </main>

        <footer className="flex flex-col gap-1 border-t border-line bg-surface/70 px-3 py-3 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                !isConfigured ? 'bg-arena' : isOnline ? 'bg-salvia' : 'bg-arena'
              }`}
            />
            <span>
              {!isConfigured
                ? 'Modo demo (sin Supabase)'
                : isOnline
                  ? 'Supabase conectado'
                  : 'Sin conexión · datos locales'}
            </span>
            <span className="text-muted/50">&bull;</span>
            <span className="truncate">
              Ruta: <code className="text-muted">{location.pathname}</code>
            </span>
          </div>
          <span>Scoreboard Juvenil · Etapa 8</span>
        </footer>
      </div>
    </div>
  );
};
