import React, { useEffect, useRef, useState } from 'react';
import type { ProfileRow, UserRole } from '@/types/database';
import { PRIVILEGED_USER_ROLES } from '@/domain/users';
import { useAdminUsers, useAuth } from '@/hooks';
import { formatDateTime } from '@/utils';
import {
  Badge,
  Button,
  Card,
  LoadingScreen,
  Modal,
} from '@/components/common';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

type PrivilegedRole = Exclude<UserRole, 'Observer'>;

export const AdminUsersPage: React.FC = () => {
  const { role, permissions, isConfigured } = useAuth();
  const {
    profiles,
    isLoading,
    isMutating,
    error,
    refresh,
    createUser,
    updateUserRole,
    setUserActive,
  } = useAdminUsers();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [newRole, setNewRole] = useState<PrivilegedRole>('Helper');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [toggleTarget, setToggleTarget] = useState<{
    profile: ProfileRow;
    nextActive: boolean;
  } | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = (next: Feedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 4500);
  };

  const canManage = permissions.canManageUsers && role === 'Superadmin';

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const result = await createUser({
      email,
      password,
      fullName,
      role: newRole,
    });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `Usuario ${email.trim().toLowerCase()} creado con rol ${newRole}.`,
      });
      setEmail('');
      setPassword('');
      setFullName('');
      setNewRole('Helper');
    } else {
      setFormError(result.error ?? 'No se pudo crear el usuario.');
    }
  };

  const handleRoleChange = async (
    profile: ProfileRow,
    nextRole: UserRole
  ) => {
    if (nextRole === profile.role) return;
    const result = await updateUserRole({
      userId: profile.id,
      role: nextRole,
    });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `Rol de ${profile.email} actualizado a ${nextRole}.`,
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo actualizar el rol.',
      });
    }
  };

  const confirmToggle = async () => {
    if (!toggleTarget) return;
    const { profile, nextActive } = toggleTarget;
    const result = await setUserActive({
      userId: profile.id,
      isActive: nextActive,
    });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `${profile.email} ${nextActive ? 'activado' : 'desactivado'}.`,
      });
      setToggleTarget(null);
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo cambiar el estado del usuario.',
      });
      setToggleTarget(null);
    }
  };

  const roleOptionsFor = (profile: ProfileRow): UserRole[] => {
    const base = [...PRIVILEGED_USER_ROLES] as UserRole[];
    return base.includes(profile.role) ? base : [profile.role, ...base];
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge variant="info">Usuarios y roles</Badge>
            <Badge variant={isConfigured ? 'success' : 'default'}>
              {isConfigured ? 'Edge Function segura' : 'Modo demo local'}
            </Badge>
          </div>
          <h2 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Cuentas privilegiadas
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            Solo Superadmin crea usuarios con Helper, Admin o Superadmin. La
            contraseña se envía a Supabase Auth mediante una Edge Function con
            verificación de sesión y rol.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void refresh()}
          disabled={isLoading || isMutating}
        >
          {isLoading ? 'Actualizando...' : 'Actualizar'}
        </Button>
      </div>

      {!canManage && (
        <div
          role="alert"
          className="rounded-xl border border-terracota/50 bg-terracota/15 p-3 text-xs text-ink"
        >
          Solo un Superadmin activo puede gestionar usuarios y privilegios.
        </div>
      )}

      {!isConfigured && (
        <div className="rounded-xl border border-arena/45 bg-arena/10 p-3 text-xs text-muted">
          En modo demo los cambios se guardan solo en este navegador. Para crear
          cuentas reales configura Supabase, aplica la migración 007 y despliega la
          Edge Function <code className="text-ink">admin-manage-users</code>.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-xs font-semibold ${
            feedback.type === 'error'
              ? 'border-terracota/60 bg-terracota/15 text-ink'
              : 'border-salvia/50 bg-salvia/15 text-ink'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-terracota/50 bg-terracota/15 p-3 text-xs text-ink"
        >
          {error}
        </div>
      )}

      {canManage && (
        <Card className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-ink">Crear usuario</h3>
            <p className="text-xs text-muted">
              Correo, contraseña temporal y rol privilegiado. El perfil se crea
              activo por defecto.
            </p>
          </div>

          <form
            onSubmit={(event) => void handleCreate(event)}
            className="grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            <div>
              <label
                htmlFor="new-user-email"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Correo electrónico
              </label>
              <input
                id="new-user-email"
                type="email"
                autoComplete="off"
                required
                value={email}
                disabled={isMutating}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="persona@evento.com"
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-password"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Contraseña temporal
              </label>
              <input
                id="new-user-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                disabled={isMutating}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 8 caracteres"
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-name"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Nombre completo (opcional)
              </label>
              <input
                id="new-user-name"
                type="text"
                maxLength={120}
                value={fullName}
                disabled={isMutating}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Ej. Sofía Ramírez"
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-role"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Rol
              </label>
              <select
                id="new-user-role"
                value={newRole}
                disabled={isMutating}
                onChange={(event) =>
                  setNewRole(event.target.value as PrivilegedRole)
                }
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              >
                {PRIVILEGED_USER_ROLES.map((roleName) => (
                  <option key={roleName} value={roleName}>
                    {roleName}
                  </option>
                ))}
              </select>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-xs font-semibold text-terracota md:col-span-2"
              >
                {formError}
              </p>
            )}

            <div className="md:col-span-2">
              <Button
                type="submit"
                className="w-full sm:w-auto"
                disabled={isMutating}
              >
                {isMutating ? 'Guardando...' : 'Crear usuario privilegiado'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-ink">Usuarios registrados</h3>
          <p className="text-xs text-muted">
            Se protege siempre al menos un Superadmin activo. No puedes desactivar
            tu propia cuenta ni degradar tu propio rol.
          </p>
        </div>

        {isLoading ? (
          <LoadingScreen
            message="Cargando usuarios..."
            submessage="Consultando perfiles y roles"
          />
        ) : profiles.length === 0 ? (
          <Card className="text-center text-sm text-muted">
            No hay perfiles registrados para mostrar.
          </Card>
        ) : (
          <ul className="space-y-3">
            {profiles.map((profile) => (
              <li
                key={profile.id}
                className="rounded-2xl border border-line bg-surface/95 p-4 shadow-lg"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-ink">
                        {profile.full_name || profile.email}
                      </span>
                      <Badge variant={profile.is_active ? 'success' : 'default'}>
                        {profile.is_active ? 'Activo' : 'Inactivo'}
                      </Badge>
                      <Badge variant="info">{profile.role}</Badge>
                    </div>
                    <p className="truncate text-xs text-muted">{profile.email}</p>
                    <p className="mt-0.5 text-[11px] text-muted/70">
                      Actualizado: {formatDateTime(profile.updated_at)}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <label className="sr-only" htmlFor={`role-${profile.id}`}>
                        Rol de {profile.email}
                      </label>
                      <select
                        id={`role-${profile.id}`}
                        value={profile.role}
                        disabled={isMutating}
                        onChange={(event) =>
                          void handleRoleChange(
                            profile,
                            event.target.value as UserRole
                          )
                        }
                        className="min-h-11 rounded-xl border border-line bg-bg px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
                      >
                        {roleOptionsFor(profile).map((roleName) => (
                          <option key={roleName} value={roleName}>
                            {roleName}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant={profile.is_active ? 'outline' : 'secondary'}
                        size="sm"
                        disabled={isMutating}
                        onClick={() =>
                          setToggleTarget({
                            profile,
                            nextActive: !profile.is_active,
                          })
                        }
                        className={
                          profile.is_active
                            ? 'border-terracota/50 text-terracota hover:bg-terracota/15'
                            : ''
                        }
                      >
                        {profile.is_active ? 'Desactivar' : 'Activar'}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        isOpen={Boolean(toggleTarget)}
        onClose={() => {
          if (!isMutating) setToggleTarget(null);
        }}
        title={
          toggleTarget?.nextActive
            ? 'Activar usuario'
            : 'Desactivar usuario'
        }
        description="El cambio se aplica al perfil y bloquea o restaura el acceso en Supabase Auth."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setToggleTarget(null)}
              disabled={isMutating}
            >
              Cancelar
            </Button>
            <Button
              variant={toggleTarget?.nextActive ? 'primary' : 'danger'}
              onClick={() => void confirmToggle()}
              disabled={isMutating}
            >
              {isMutating
                ? 'Aplicando...'
                : toggleTarget?.nextActive
                  ? 'Sí, activar'
                  : 'Sí, desactivar'}
            </Button>
          </>
        }
      >
        {toggleTarget && (
          <p className="text-xs text-muted">
            ¿{toggleTarget.nextActive ? 'Activar' : 'Desactivar'} a{' '}
            <strong className="text-ink">{toggleTarget.profile.email}</strong>?
            {!toggleTarget.nextActive &&
              toggleTarget.profile.role === 'Superadmin' && (
                <span className="mt-2 block rounded-lg border border-arena/45 bg-arena/10 p-2 text-muted">
                  Si es el último Superadmin activo, la operación será rechazada.
                </span>
              )}
          </p>
        )}
      </Modal>
    </div>
  );
};
