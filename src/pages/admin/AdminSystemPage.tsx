import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Badge, Button, LoadingScreen } from '@/components/common';
import { useAuth } from '@/hooks';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import type { CompetitionRow, RolePermissions } from '@/types';

interface DiagnosticState {
  competition: CompetitionRow | null;
  groupCount: number;
  readError: string | null;
  realtimeStatus: RealtimeSubscriptionStatus;
  realtimeEvents: number;
  lastCheckedAt: string | null;
}

const PERMISSION_LABELS: Array<{ key: keyof RolePermissions; label: string }> = [
  { key: 'canManageCompetitions', label: 'Gestionar competencias' },
  { key: 'canManageGroups', label: 'Gestionar grupos' },
  { key: 'canRecordPoints', label: 'Registrar puntos' },
  { key: 'canUndoMovements', label: 'Deshacer movimientos' },
  { key: 'canManageUsers', label: 'Gestionar usuarios y roles' },
  { key: 'canViewAudits', label: 'Ver auditoría' },
  { key: 'canChangeSettings', label: 'Cambiar ajustes' },
  { key: 'canClearHistory', label: 'Borrar historial completo' },
  { key: 'canPlayTuttiFrutti', label: 'Operar Tutti Frutti' },
];

export const AdminSystemPage: React.FC = () => {
  const { user, profile, role, permissions, isConfigured, isAuthenticated } = useAuth();
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [state, setState] = useState<DiagnosticState>({
    competition: null,
    groupCount: 0,
    readError: null,
    realtimeStatus: 'DISCONNECTED',
    realtimeEvents: 0,
    lastCheckedAt: null,
  });

  const mountedRef = useRef(true);

  const runChecks = useCallback(async () => {
    if (!isSupabaseConfigured() || !isAuthenticated) {
      setState((prev) => ({
        ...prev,
        competition: null,
        groupCount: 0,
        readError: null,
        realtimeStatus: 'DISCONNECTED',
        lastCheckedAt: new Date().toISOString(),
      }));
      return;
    }

    setIsChecking(true);
    try {
      const client = getSupabaseClient();

      const { data: competitionData, error: competitionError } = await client
        .from('competitions')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (competitionError) {
        throw new Error(competitionError.message);
      }

      const competition = (competitionData as CompetitionRow | null) ?? null;
      let groupCount = 0;

      if (competition) {
        const { count, error: groupsError } = await client
          .from('groups')
          .select('id', { count: 'exact', head: true })
          .eq('competition_id', competition.id);

        if (groupsError) {
          throw new Error(groupsError.message);
        }
        groupCount = count ?? 0;
      }

      if (!mountedRef.current) return;
      setState((prev) => ({
        ...prev,
        competition,
        groupCount,
        readError: null,
        lastCheckedAt: new Date().toISOString(),
      }));
    } catch (err) {
      if (!mountedRef.current) return;
      setState((prev) => ({
        ...prev,
        readError: err instanceof Error ? err.message : 'Error desconocido al consultar Supabase',
        lastCheckedAt: new Date().toISOString(),
      }));
    } finally {
      if (mountedRef.current) setIsChecking(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    mountedRef.current = true;
    void runChecks();
    return () => {
      mountedRef.current = false;
    };
  }, [runChecks]);

  const competitionId = state.competition?.id;

  useEffect(() => {
    if (!competitionId || !isSupabaseConfigured() || !isAuthenticated) {
      setState((prev) => ({ ...prev, realtimeStatus: 'DISCONNECTED' }));
      return;
    }

    const { unsubscribe } = realtimeService.subscribeToCompetition(competitionId, {
      onStatusChange: (status) => {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, realtimeStatus: status }));
      },
      onGroupChange: () => {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, realtimeEvents: prev.realtimeEvents + 1 }));
      },
      onMovementChange: () => {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, realtimeEvents: prev.realtimeEvents + 1 }));
      },
      onCompetitionChange: () => {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, realtimeEvents: prev.realtimeEvents + 1 }));
      },
      onResultChange: () => {
        if (!mountedRef.current) return;
        setState((prev) => ({ ...prev, realtimeEvents: prev.realtimeEvents + 1 }));
      },
    });

    return () => {
      void unsubscribe();
    };
  }, [competitionId, isAuthenticated]);

  if (!isConfigured) {
    return (
      <Card className="space-y-4 max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-black text-ink">Diagnóstico del sistema</h2>
          <Badge variant="warning">Modo demo</Badge>
        </div>
        <p className="text-sm text-muted">
          Supabase aún no está configurado, por lo que no hay conexión real que verificar.
          Completa <code className="text-arena">.env.local</code> y aplica el esquema SQL.
        </p>
        <Link to="/login" className="text-azulgris hover:text-arena text-sm font-semibold">
          Ver instrucciones en /login →
        </Link>
      </Card>
    );
  }

  const environmentOk = isConfigured;
  const sessionOk = isAuthenticated && Boolean(user);
  const profileOk = Boolean(profile);
  const dataOk = !state.readError && Boolean(state.competition) && state.groupCount >= 6;
  const realtimeOk = state.realtimeStatus === 'SUBSCRIBED';
  const allOk = environmentOk && sessionOk && profileOk && dataOk && realtimeOk;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-arena/15 text-arena border border-arena/40">
            Sistema
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-ink mt-1">
            Diagnóstico Supabase
          </h2>
          <p className="text-xs sm:text-sm text-muted">
            Verificación en vivo de entorno, sesión, RLS, datos semilla y Realtime.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void runChecks()} disabled={isChecking}>
          {isChecking ? 'Comprobando...' : 'Recargar comprobaciones'}
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">1. Entorno</span>
            <Badge variant={environmentOk ? 'success' : 'danger'}>
              {environmentOk ? 'OK' : 'Falta'}
            </Badge>
          </div>
          <p className="text-sm font-semibold text-ink">Variables de entorno</p>
          <p className="text-[11px] text-muted/80">
            {environmentOk ? 'VITE_SUPABASE_URL y ANON_KEY definidas' : 'Revisa .env.local'}
          </p>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">2. Sesión Auth</span>
            <Badge variant={sessionOk ? 'success' : 'danger'}>{sessionOk ? 'OK' : 'Sin sesión'}</Badge>
          </div>
          <p className="text-sm font-semibold text-ink truncate">{user?.email ?? '—'}</p>
          <p className="text-[11px] text-muted/80">
            {sessionOk ? 'Token de Supabase Auth activo' : 'Inicia sesión en /login'}
          </p>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">3. Perfil / Rol</span>
            <Badge variant={profileOk ? 'success' : 'danger'}>{profileOk ? 'OK' : 'Falta'}</Badge>
          </div>
          <p className="text-sm font-semibold text-ink">Rol real: {role}</p>
          <p className="text-[11px] text-muted/80">
            {profileOk
              ? `Perfil ${profile?.is_active ? 'activo' : 'inactivo'}`
              : 'Aplica schema.sql y crea el usuario después'}
          </p>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">4. Datos / RLS</span>
            <Badge variant={dataOk ? 'success' : state.readError ? 'danger' : 'warning'}>
              {dataOk ? 'OK' : state.readError ? 'Error' : 'Parcial'}
            </Badge>
          </div>
          <p className="text-sm font-semibold text-ink truncate">
            {state.competition ? state.competition.name : 'Sin competencia activa'}
          </p>
          <p className="text-[11px] text-muted/80">
            {state.groupCount} grupos detectados (mín. 6)
          </p>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">5. Realtime</span>
            <Badge variant={realtimeOk ? 'success' : 'warning'}>
              {state.realtimeStatus}
            </Badge>
          </div>
          <p className="text-sm font-semibold text-ink">Canal WebSocket</p>
          <p className="text-[11px] text-muted/80">
            Eventos recibidos: {state.realtimeEvents}
          </p>
        </Card>
      </div>

      {state.readError && (
        <div className="p-4 rounded-xl bg-terracota/15 border border-terracota/50 text-terracota text-xs space-y-1">
          <p className="font-bold">Error de lectura (RLS / esquema):</p>
          <p className="font-mono">{state.readError}</p>
          <p className="text-terracota/80">
            Verifica que ejecutaste <code>supabase/schema.sql</code> y <code>supabase/seed.sql</code>,
            y que el usuario tiene un perfil en <code>profiles</code>.
          </p>
        </div>
      )}

      {!state.readError && state.competition && state.groupCount === 0 && (
        <div className="p-4 rounded-xl bg-arena/10/60 border border-arena/50 text-arena text-xs">
          La competencia existe pero no hay grupos. Ejecuta <code>supabase/seed.sql</code> o crea
          grupos desde la administración.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h3 className="font-bold text-ink">Permisos efectivos del rol</h3>
            <Badge variant={allOk ? 'success' : 'info'}>{role}</Badge>
          </div>
          <ul className="space-y-2">
            {PERMISSION_LABELS.map(({ key, label }) => (
              <li
                key={key}
                className="flex items-center justify-between p-2.5 rounded-lg bg-bg/60 border border-line text-xs"
              >
                <span className="text-ink/90">{label}</span>
                <Badge variant={permissions[key] ? 'success' : 'default'}>
                  {permissions[key] ? 'Permitido' : 'Denegado'}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted/80">
            Los permisos mostrados son informativos. La autorización real la impone PostgreSQL
            mediante RLS y triggers.
          </p>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <h3 className="font-bold text-ink">Estado de la verificación</h3>
            <Badge variant={allOk ? 'success' : 'warning'}>
              {allOk ? 'Todo listo' : 'Revisar pendientes'}
            </Badge>
          </div>

          {isChecking && !state.lastCheckedAt ? (
            <LoadingScreen
              message="Verificando conexión con Supabase..."
              submessage="Consultando Auth, tablas RLS y Realtime"
            />
          ) : (
            <ul className="space-y-2 text-xs text-ink/90">
              <li className="flex justify-between gap-3">
                <span>Variables de entorno</span>
                <Badge variant={environmentOk ? 'success' : 'danger'}>
                  {environmentOk ? 'OK' : 'Pendiente'}
                </Badge>
              </li>
              <li className="flex justify-between gap-3">
                <span>Sesión autenticada</span>
                <Badge variant={sessionOk ? 'success' : 'danger'}>
                  {sessionOk ? 'OK' : 'Pendiente'}
                </Badge>
              </li>
              <li className="flex justify-between gap-3">
                <span>Perfil en tabla `profiles`</span>
                <Badge variant={profileOk ? 'success' : 'danger'}>
                  {profileOk ? 'OK' : 'Pendiente'}
                </Badge>
              </li>
              <li className="flex justify-between gap-3">
                <span>Lectura de competencia y grupos</span>
                <Badge variant={dataOk ? 'success' : 'danger'}>
                  {dataOk ? 'OK' : 'Pendiente'}
                </Badge>
              </li>
              <li className="flex justify-between gap-3">
                <span>Suscripción Realtime</span>
                <Badge variant={realtimeOk ? 'success' : 'warning'}>
                  {realtimeOk ? 'OK' : state.realtimeStatus}
                </Badge>
              </li>
            </ul>
          )}

          <div className="pt-3 border-t border-line text-[11px] text-muted/80 space-y-1">
            <p>
              Última comprobación:{' '}
              <span className="font-mono text-muted">
                {state.lastCheckedAt ?? '—'}
              </span>
            </p>
            <p>
              Para probar Realtime, registra un movimiento en otra sesión o modifica un grupo y
              observa el contador de eventos.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
};
