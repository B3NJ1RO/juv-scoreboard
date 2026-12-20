import React from 'react';
import type { ProfileRow, ScoreMovementRow } from '@/types/database';
import type { GroupRow } from '@/types/database';
import { ScoreBadge } from '@/components/common/ScoreBadge';
import { formatTimestamp, resolveOperatorName } from '@/utils';
import { Button } from '@/components/common/Button';

export interface HistoryFeedAdminProps {
  entries: ScoreMovementRow[];
  groups: GroupRow[];
  profiles: ProfileRow[];
  onUndoClick?: (entry: ScoreMovementRow, groupName: string) => void;
  canUndo?: boolean;
  pendingMovementIds?: ReadonlySet<string>;
  pendingSyncMovementIds?: ReadonlySet<string>;
  maxItems?: number;
  scoreEpoch?: number;
}

const OPERATION_LABELS: Record<ScoreMovementRow['operation_type'], string> = {
  quick: 'Rápido',
  custom: 'Personalizado',
  bulk: 'Global',
  undo: 'Ajuste',
};

export const HistoryFeedAdmin: React.FC<HistoryFeedAdminProps> = ({
  entries,
  groups,
  profiles,
  onUndoClick,
  canUndo = false,
  pendingMovementIds,
  pendingSyncMovementIds,
  maxItems = 5,
  scoreEpoch,
}) => {
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const displayedEntries = entries.slice(0, maxItems);
  const effectiveEpoch =
    scoreEpoch ?? Math.max(0, ...entries.map((entry) => entry.score_epoch ?? 0));

  if (displayedEntries.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-muted">
        No hay movimientos registrados recientemente.
      </div>
    );
  }

  return (
    <div className="divide-y divide-line/80">
      {displayedEntries.map((entry) => {
        const group = groupMap.get(entry.group_id);
        const groupName = group ? group.name : 'Grupo no encontrado';
        const groupColor = group ? group.color : '#739099';
        const isPending = pendingMovementIds?.has(entry.id) ?? false;
        const isPendingSync = pendingSyncMovementIds?.has(entry.id) ?? false;
        const operatorName = resolveOperatorName(entry.created_by, profiles);
        const undoneByName = resolveOperatorName(entry.undone_by, profiles);
        const previousEpoch = (entry.score_epoch ?? 0) !== effectiveEpoch;

        return (
          <div
            key={entry.id}
            className={`flex items-start justify-between gap-3 py-3 text-xs transition-colors ${
              entry.undone ? 'opacity-50' : ''
            }`}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full shadow-sm"
                style={{ backgroundColor: groupColor }}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`truncate font-bold text-ink ${
                      entry.undone ? 'line-through' : ''
                    }`}
                  >
                    {groupName}
                  </span>
                  <ScoreBadge delta={entry.points} size="sm" />
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                    {OPERATION_LABELS[entry.operation_type]}
                  </span>
                  {previousEpoch && (
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                      Ronda anterior
                    </span>
                  )}
                  {isPendingSync && (
                    <span className="rounded border border-arena/45 bg-arena/15 px-1.5 py-0.5 text-[10px] font-semibold text-arena">
                      Pendiente de sincronizar
                    </span>
                  )}
                  {entry.undone && (
                    <span className="rounded border border-terracota/50 bg-terracota/15 px-1.5 py-0.5 text-[10px] font-semibold text-terracota">
                      Revertido
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                  <span>{operatorName}</span>
                  <span>&bull;</span>
                  <span>{formatTimestamp(entry.created_at)}</span>
                </div>
                {entry.reason && (
                  <p className="mt-1 break-words text-[11px] text-muted">
                    {entry.reason}
                  </p>
                )}
                {entry.undone && entry.undone_at && (
                  <p className="mt-1 text-[11px] text-terracota">
                    Revertido por {undoneByName} &bull; {formatTimestamp(entry.undone_at)}
                  </p>
                )}
              </div>
            </div>

            {!entry.undone && !previousEpoch && onUndoClick && (
              canUndo ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isPending}
                  onClick={() => onUndoClick(entry, groupName)}
                  className="shrink-0 px-2 py-1 text-xs text-muted hover:bg-terracota/15 hover:text-terracota"
                  title="Deshacer este movimiento"
                >
                  {isPending ? 'Revirtiendo...' : 'Deshacer'}
                </Button>
              ) : (
                <span className="shrink-0 pt-1 text-[10px] text-muted">
                  Solo Admin
                </span>
              )
            )}
            {!entry.undone && previousEpoch && (
              <span className="shrink-0 pt-1 text-[10px] text-muted">
                No reversible
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};
