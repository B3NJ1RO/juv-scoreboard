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
  maxItems?: number;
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
  maxItems = 5,
}) => {
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const displayedEntries = entries.slice(0, maxItems);

  if (displayedEntries.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-slate-500">
        No hay movimientos registrados recientemente.
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800/80">
      {displayedEntries.map((entry) => {
        const group = groupMap.get(entry.group_id);
        const groupName = group ? group.name : 'Grupo no encontrado';
        const groupColor = group ? group.color : '#6366f1';
        const isPending = pendingMovementIds?.has(entry.id) ?? false;
        const operatorName = resolveOperatorName(entry.created_by, profiles);
        const undoneByName = resolveOperatorName(entry.undone_by, profiles);

        return (
          <div
            key={entry.id}
            className={`py-3 flex items-start justify-between gap-3 text-xs transition-colors ${
              entry.undone ? 'opacity-50' : ''
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm mt-1"
                style={{ backgroundColor: groupColor }}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`font-bold text-slate-200 truncate ${
                      entry.undone ? 'line-through' : ''
                    }`}
                  >
                    {groupName}
                  </span>
                  <ScoreBadge delta={entry.points} size="sm" />
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-slate-400">
                    {OPERATION_LABELS[entry.operation_type]}
                  </span>
                  {entry.undone && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-950/70 text-[10px] font-semibold text-rose-300 border border-rose-900/60">
                      Revertido
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 mt-1">
                  <span>{operatorName}</span>
                  <span>&bull;</span>
                  <span>{formatTimestamp(entry.created_at)}</span>
                </div>
                {entry.reason && (
                  <p className="text-[11px] text-slate-400 mt-1 break-words">
                    {entry.reason}
                  </p>
                )}
                {entry.undone && entry.undone_at && (
                  <p className="text-[11px] text-rose-300/80 mt-1">
                    Revertido por {undoneByName} &bull; {formatTimestamp(entry.undone_at)}
                  </p>
                )}
              </div>
            </div>

            {!entry.undone && onUndoClick && (
              canUndo ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isPending}
                  onClick={() => onUndoClick(entry, groupName)}
                  className="text-xs text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 px-2 py-1 shrink-0"
                  title="Deshacer este movimiento"
                >
                  {isPending ? 'Revirtiendo...' : 'Deshacer'}
                </Button>
              ) : (
                <span className="text-[10px] text-slate-500 shrink-0 pt-1">
                  Solo Admin
                </span>
              )
            )}
          </div>
        );
      })}
    </div>
  );
};
