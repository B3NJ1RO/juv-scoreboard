import type { ScoreOperationType } from '@/types';
import type { GroupRow, ScoreMovementRow } from '@/types/database';

export const DISPLAY_MOVEMENT_LIMIT = 50;
export const DISPLAY_FEED_LIMIT = 5;

export type DisplayConnectionState =
  | 'demo'
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'offline'
  | 'error';

export type DisplayConnectionTone = 'live' | 'warning' | 'danger' | 'demo';

export interface DisplayConnectionMeta {
  label: string;
  tone: DisplayConnectionTone;
}

export interface DisplayRealtimeStatus {
  status: 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR' | 'DISCONNECTED';
}

export interface DisplayMovementItem {
  id: string;
  groupId: string;
  groupName: string;
  groupColor: string;
  points: number;
  operationType: ScoreOperationType;
  reason: string | null;
  createdAt: string;
}

export interface DisplayGridLayout {
  columns: number;
  rows: number;
}

export interface GroupRealtimeChange {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new?: GroupRow;
  old?: Partial<GroupRow>;
}

export interface MovementRealtimeChange {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new?: ScoreMovementRow;
  old?: Partial<ScoreMovementRow>;
}

export const DISPLAY_OPERATION_LABELS: Record<ScoreOperationType, string> = {
  quick: 'Rápido',
  custom: 'Personalizado',
  bulk: 'Global',
  undo: 'Ajuste',
};

export function sortGroupsForDisplay(groups: GroupRow[]): GroupRow[] {
  return [...groups].sort((a, b) => {
    if (a.display_order !== b.display_order) {
      return a.display_order - b.display_order;
    }
    return a.name.localeCompare(b.name);
  });
}

export function getVisibleDisplayGroups(groups: GroupRow[]): GroupRow[] {
  return sortGroupsForDisplay(groups.filter((group) => group.is_active));
}

export function sortMovementsByRecent(
  movements: ScoreMovementRow[],
  limit = DISPLAY_MOVEMENT_LIMIT
): ScoreMovementRow[] {
  return [...movements]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export function getDisplayMovements(
  movements: ScoreMovementRow[],
  groups: GroupRow[],
  limit = DISPLAY_MOVEMENT_LIMIT
): DisplayMovementItem[] {
  const visibleGroups = new Map(
    getVisibleDisplayGroups(groups).map((group) => [group.id, group])
  );

  return sortMovementsByRecent(movements, Number.MAX_SAFE_INTEGER)
    .filter((movement) => !movement.undone)
    .map((movement) => {
      const group = visibleGroups.get(movement.group_id);
      if (!group) return null;

      return {
        id: movement.id,
        groupId: group.id,
        groupName: group.name,
        groupColor: group.color,
        points: movement.points,
        operationType: movement.operation_type,
        reason: movement.reason,
        createdAt: movement.created_at,
      } satisfies DisplayMovementItem;
    })
    .filter((item): item is DisplayMovementItem => item !== null)
    .slice(0, limit);
}

export function getLatestDisplayMovementByGroup(
  movements: DisplayMovementItem[]
): Map<string, DisplayMovementItem> {
  const latest = new Map<string, DisplayMovementItem>();

  for (const movement of movements) {
    if (!latest.has(movement.groupId)) {
      latest.set(movement.groupId, movement);
    }
  }

  return latest;
}

export function getDisplayGridLayout(count: number): DisplayGridLayout {
  if (count <= 0) return { columns: 1, rows: 1 };
  if (count === 1) return { columns: 1, rows: 1 };
  if (count === 2) return { columns: 2, rows: 1 };
  if (count <= 4) return { columns: 2, rows: 2 };
  if (count <= 6) return { columns: 3, rows: 2 };
  if (count <= 8) return { columns: 4, rows: 2 };

  const columns = 5;
  return { columns, rows: Math.max(2, Math.ceil(count / columns)) };
}

export function getGroupInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

export function resolveDisplayConnectionState(input: {
  isConfigured: boolean;
  isOnline: boolean;
  isLoading: boolean;
  hasData: boolean;
  hasError: boolean;
  realtimeStatus: DisplayRealtimeStatus['status'];
}): DisplayConnectionState {
  if (!input.isConfigured) return 'demo';
  if (!input.isOnline) return 'offline';
  if (input.hasError && !input.hasData) return 'error';
  if (input.realtimeStatus === 'SUBSCRIBED') return 'live';
  if (input.isLoading && !input.hasData) return 'connecting';
  return 'reconnecting';
}

export function getDisplayConnectionMeta(
  state: DisplayConnectionState
): DisplayConnectionMeta {
  switch (state) {
    case 'live':
      return { label: 'En vivo', tone: 'live' };
    case 'connecting':
      return { label: 'Conectando…', tone: 'warning' };
    case 'reconnecting':
      return { label: 'Reconectando…', tone: 'warning' };
    case 'offline':
      return { label: 'Sin conexión', tone: 'danger' };
    case 'error':
      return { label: 'Sin datos', tone: 'danger' };
    case 'demo':
    default:
      return { label: 'Modo demo', tone: 'demo' };
  }
}

export function describeDisplayMovement(movement: DisplayMovementItem): string {
  const points = movement.points > 0 ? `+${movement.points}` : `${movement.points}`;
  const base = `${movement.groupName} ${movement.points > 0 ? 'sumó' : 'recibió'} ${points} pts`;
  return movement.reason ? `${base} · ${movement.reason}` : base;
}

export function applyGroupRealtimeChange(
  groups: GroupRow[],
  change: GroupRealtimeChange
): GroupRow[] {
  if (change.eventType === 'DELETE') {
    const removedId = change.old?.id;
    return removedId ? groups.filter((group) => group.id !== removedId) : groups;
  }

  if (!change.new) return groups;

  if (change.eventType === 'UPDATE') {
    const exists = groups.some((group) => group.id === change.new!.id);
    if (!exists) {
      return sortGroupsForDisplay([...groups, change.new]);
    }
    return sortGroupsForDisplay(
      groups.map((group) => (group.id === change.new!.id ? change.new! : group))
    );
  }

  return sortGroupsForDisplay([
    ...groups.filter((group) => group.id !== change.new!.id),
    change.new,
  ]);
}

export function applyMovementRealtimeChange(
  movements: ScoreMovementRow[],
  change: MovementRealtimeChange,
  limit = DISPLAY_MOVEMENT_LIMIT
): ScoreMovementRow[] {
  if (change.eventType === 'DELETE') {
    const removedId = change.old?.id;
    return removedId ? movements.filter((movement) => movement.id !== removedId) : movements;
  }

  if (!change.new) return movements;

  return sortMovementsByRecent(
    [
      change.new,
      ...movements.filter((movement) => movement.id !== change.new!.id),
    ],
    limit
  );
}
