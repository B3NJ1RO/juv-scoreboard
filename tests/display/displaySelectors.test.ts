import { describe, expect, it } from 'vitest';
import type { GroupRow, ScoreMovementRow } from '@/types/database';
import {
  applyGroupRealtimeChange,
  applyMovementRealtimeChange,
  describeDisplayMovement,
  getDisplayConnectionMeta,
  getDisplayGridLayout,
  getDisplayMovements,
  getGroupInitials,
  getLatestDisplayMovementByGroup,
  getVisibleDisplayGroups,
  resolveDisplayConnectionState,
  sortGroupsForDisplay,
} from '@/domain/display';

const makeGroup = (overrides: Partial<GroupRow> = {}): GroupRow => ({
  id: 'group-1',
  competition_id: 'competition-1',
  name: 'Fénix Radiante',
  color: '#f97316',
  is_active: true,
  display_order: 1,
  score: 120,
  created_at: '2026-12-18T18:00:00Z',
  updated_at: '2026-12-18T18:00:00Z',
  ...overrides,
});

const makeMovement = (
  overrides: Partial<ScoreMovementRow> = {}
): ScoreMovementRow => ({
  id: 'movement-1',
  competition_id: 'competition-1',
  group_id: 'group-1',
  points: 10,
  operation_type: 'quick',
  reason: 'Participación destacada',
  created_by: 'operator-1',
  undone: false,
  undone_at: null,
  undone_by: null,
  related_movement_id: null,
  score_epoch: 0,
  created_at: '2026-12-18T20:00:00Z',
  ...overrides,
});

const groups: GroupRow[] = [
  makeGroup({ id: 'group-2', name: 'Titanes Azules', color: '#3b82f6', display_order: 2 }),
  makeGroup({ id: 'group-3', name: 'Leones Dorados', color: '#eab308', display_order: 3 }),
  makeGroup({ id: 'group-1', name: 'Fénix Radiante', color: '#f97316', display_order: 1 }),
  makeGroup({
    id: 'group-4',
    name: 'Grupo Inactivo',
    color: '#64748b',
    display_order: 4,
    is_active: false,
  }),
];

const movements: ScoreMovementRow[] = [
  makeMovement({ id: 'mov-1', group_id: 'group-1', points: 50, created_at: '2026-12-18T20:03:00Z' }),
  makeMovement({
    id: 'mov-2',
    group_id: 'group-2',
    points: -10,
    operation_type: 'custom',
    reason: 'Penalización',
    created_at: '2026-12-18T20:02:00Z',
  }),
  makeMovement({
    id: 'mov-3',
    group_id: 'group-3',
    points: 100,
    operation_type: 'bulk',
    created_at: '2026-12-18T20:01:00Z',
    undone: true,
  }),
  makeMovement({
    id: 'mov-4',
    group_id: 'group-4',
    points: 25,
    created_at: '2026-12-18T20:00:30Z',
  }),
  makeMovement({
    id: 'mov-5',
    group_id: 'group-1',
    points: 10,
    created_at: '2026-12-18T20:00:00Z',
  }),
];

describe('Proyección OBS - selectores y estados', () => {
  it('ordena grupos por orden de presentación y oculta los inactivos', () => {
    expect(sortGroupsForDisplay(groups).map((group) => group.id)).toEqual([
      'group-1',
      'group-2',
      'group-3',
      'group-4',
    ]);
    expect(getVisibleDisplayGroups(groups).map((group) => group.id)).toEqual([
      'group-1',
      'group-2',
      'group-3',
    ]);
  });

  it('muestra movimientos recientes activos, ordenados y sin exponer totales', () => {
    const result = getDisplayMovements(movements, groups, 10);

    expect(result.map((item) => item.id)).toEqual(['mov-1', 'mov-2', 'mov-5']);
    expect(result[0]).toMatchObject({
      groupName: 'Fénix Radiante',
      groupColor: '#f97316',
      points: 50,
      operationType: 'quick',
    });
    expect(Object.keys(result[0]!)).not.toContain('score');
    expect(result.find((item) => item.id === 'mov-3')).toBeUndefined();
    expect(result.find((item) => item.id === 'mov-4')).toBeUndefined();
  });

  it('respeta el límite de movimientos recientes', () => {
    expect(getDisplayMovements(movements, groups, 2).map((item) => item.id)).toEqual([
      'mov-1',
      'mov-2',
    ]);
  });

  it('asigna el movimiento más reciente a cada grupo', () => {
    const items = getDisplayMovements(movements, groups, 10);
    const latest = getLatestDisplayMovementByGroup(items);

    expect(latest.get('group-1')?.id).toBe('mov-1');
    expect(latest.get('group-2')?.id).toBe('mov-2');
    expect(latest.get('group-3')).toBeUndefined();
  });

  it('calcula una cuadrícula clara para 6, 8, 10 y más grupos', () => {
    expect(getDisplayGridLayout(6)).toEqual({ columns: 3, rows: 2 });
    expect(getDisplayGridLayout(8)).toEqual({ columns: 4, rows: 2 });
    expect(getDisplayGridLayout(9)).toEqual({ columns: 5, rows: 2 });
    expect(getDisplayGridLayout(10)).toEqual({ columns: 5, rows: 2 });
    expect(getDisplayGridLayout(12)).toEqual({ columns: 5, rows: 3 });
  });

  it('genera iniciales legibles para las tarjetas de grupo', () => {
    expect(getGroupInitials('Fénix Radiante')).toBe('FR');
    expect(getGroupInitials('Centellas')).toBe('CE');
    expect(getGroupInitials('   ')).toBe('?');
  });

  it('describe los movimientos para el cintillo inferior', () => {
    const positive = getDisplayMovements(movements, groups, 10)[0]!;
    const negative = getDisplayMovements(movements, groups, 10)[1]!;

    expect(describeDisplayMovement(positive)).toBe(
      'Fénix Radiante sumó +50 pts · Participación destacada'
    );
    expect(describeDisplayMovement(negative)).toBe(
      'Titanes Azules recibió -10 pts · Penalización'
    );
  });
});

describe('Proyección OBS - estados de conexión', () => {
  it('distingue demo, carga, en vivo, reconexión, sin conexión y error', () => {
    expect(
      resolveDisplayConnectionState({
        isConfigured: false,
        isOnline: true,
        isLoading: false,
        hasData: true,
        hasError: false,
        realtimeStatus: 'DISCONNECTED',
      })
    ).toBe('demo');

    expect(
      resolveDisplayConnectionState({
        isConfigured: true,
        isOnline: true,
        isLoading: true,
        hasData: false,
        hasError: false,
        realtimeStatus: 'DISCONNECTED',
      })
    ).toBe('connecting');

    expect(
      resolveDisplayConnectionState({
        isConfigured: true,
        isOnline: true,
        isLoading: false,
        hasData: true,
        hasError: false,
        realtimeStatus: 'SUBSCRIBED',
      })
    ).toBe('live');

    expect(
      resolveDisplayConnectionState({
        isConfigured: true,
        isOnline: true,
        isLoading: false,
        hasData: true,
        hasError: false,
        realtimeStatus: 'CHANNEL_ERROR',
      })
    ).toBe('reconnecting');

    expect(
      resolveDisplayConnectionState({
        isConfigured: true,
        isOnline: false,
        isLoading: false,
        hasData: true,
        hasError: false,
        realtimeStatus: 'SUBSCRIBED',
      })
    ).toBe('offline');

    expect(
      resolveDisplayConnectionState({
        isConfigured: true,
        isOnline: true,
        isLoading: false,
        hasData: false,
        hasError: true,
        realtimeStatus: 'DISCONNECTED',
      })
    ).toBe('error');
  });

  it('expone etiquetas y tonos visuales para cada estado', () => {
    expect(getDisplayConnectionMeta('live')).toEqual({ label: 'En vivo', tone: 'live' });
    expect(getDisplayConnectionMeta('connecting')).toEqual({
      label: 'Conectando…',
      tone: 'warning',
    });
    expect(getDisplayConnectionMeta('offline')).toEqual({
      label: 'Sin conexión',
      tone: 'danger',
    });
    expect(getDisplayConnectionMeta('demo')).toEqual({
      label: 'Modo demo',
      tone: 'demo',
    });
  });
});

describe('Proyección OBS - actualizaciones Realtime', () => {
  it('inserta, actualiza y elimina grupos manteniendo el orden de presentación', () => {
    let current = getVisibleDisplayGroups(groups);

    current = applyGroupRealtimeChange(current, {
      eventType: 'INSERT',
      new: makeGroup({ id: 'group-0', name: 'Nuevo Grupo', display_order: 0 }),
    });
    expect(current[0]!.id).toBe('group-0');

    current = applyGroupRealtimeChange(current, {
      eventType: 'UPDATE',
      new: makeGroup({
        id: 'group-2',
        name: 'Titanes Renovados',
        color: '#2563eb',
        display_order: 2,
      }),
    });
    expect(current.find((group) => group.id === 'group-2')?.name).toBe(
      'Titanes Renovados'
    );

    current = applyGroupRealtimeChange(current, {
      eventType: 'DELETE',
      old: { id: 'group-1' },
    });
    expect(current.some((group) => group.id === 'group-1')).toBe(false);
  });

  it('inserta movimientos nuevos al inicio y limita el historial', () => {
    const initial = movements.slice(0, 2);
    const updated = applyMovementRealtimeChange(initial, {
      eventType: 'INSERT',
      new: makeMovement({
        id: 'mov-new',
        group_id: 'group-2',
        points: 100,
        created_at: '2026-12-18T20:10:00Z',
      }),
    });

    expect(updated[0]!.id).toBe('mov-new');
    expect(applyMovementRealtimeChange(updated, {
      eventType: 'INSERT',
      new: makeMovement({
        id: 'mov-older',
        created_at: '2026-12-18T19:00:00Z',
      }),
    }, 2)).toHaveLength(2);
  });

  it('refleja una reversión Realtime y oculta el movimiento de la proyección', () => {
    const initial = getDisplayMovements(movements, groups, 10);
    expect(initial.some((item) => item.id === 'mov-1')).toBe(true);

    const updatedMovements = applyMovementRealtimeChange(movements, {
      eventType: 'UPDATE',
      new: makeMovement({
        id: 'mov-1',
        group_id: 'group-1',
        points: 50,
        undone: true,
        undone_at: '2026-12-18T20:05:00Z',
        undone_by: 'operator-1',
        created_at: '2026-12-18T20:03:00Z',
      }),
    });

    const updatedDisplay = getDisplayMovements(updatedMovements, groups, 10);
    expect(updatedDisplay.some((item) => item.id === 'mov-1')).toBe(false);
    expect(updatedDisplay[0]!.id).toBe('mov-2');
  });
});
