import React from 'react';
import type { Group, ScoreEntry } from '@/types';
import { ScoreBadge } from '@/components/common/ScoreBadge';
import { formatTimestamp } from '@/utils';
import { Button } from '@/components/common/Button';

export interface HistoryFeedAdminProps {
  entries: ScoreEntry[];
  groups: Group[];
  onUndoClick?: (entry: ScoreEntry, groupName: string) => void;
  maxItems?: number;
}

export const HistoryFeedAdmin: React.FC<HistoryFeedAdminProps> = ({
  entries,
  groups,
  onUndoClick,
  maxItems = 5,
}) => {
  const groupMap = new Map(groups.map((g) => [g.id, g]));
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
        const group = groupMap.get(entry.groupId);
        const groupName = group ? group.name : 'Grupo no especificado';
        const groupColor = group ? group.color : '#6366f1';

        return (
          <div
            key={entry.id}
            className={`py-3 flex items-center justify-between gap-3 text-xs transition-colors ${
              entry.undone ? 'opacity-40 line-through' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                style={{ backgroundColor: groupColor }}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-200 truncate">{groupName}</span>
                  <ScoreBadge delta={entry.points ?? entry.delta ?? 0} size="sm" />
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                  <span className="truncate max-w-[140px] sm:max-w-[200px]">
                    {entry.reason || 'Puntos rápidos'}
                  </span>
                  <span>&bull;</span>
                  <span>{formatTimestamp(entry.timestamp)}</span>
                </div>
              </div>
            </div>

            {!entry.undone && onUndoClick && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onUndoClick(entry, groupName)}
                className="text-xs text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 px-2 py-1"
                title="Deshacer este movimiento"
              >
                Deshacer
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
};
