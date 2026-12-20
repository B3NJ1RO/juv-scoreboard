export interface TuttiGroupRanking {
  groupId: string;
  groupName: string;
  groupColor: string;
  roundScore: number;
  matchScore: number;
  rank: number;
  isTied: boolean;
}

/**
 * Calcula el ranking ordenado de mayor a menor puntuación, aplicando empates (1, 2, 2, 4...).
 */
export function calculateTuttiRanking(
  scores: Array<{
    groupId: string;
    groupName: string;
    groupColor: string;
    roundScore: number;
    matchScore: number;
  }>,
  sortBy: 'round' | 'match' = 'round'
): TuttiGroupRanking[] {
  const sorted = [...scores].sort((a, b) => {
    const valA = sortBy === 'round' ? a.roundScore : a.matchScore;
    const valB = sortBy === 'round' ? b.roundScore : b.matchScore;
    if (valB !== valA) return valB - valA;
    return a.groupName.localeCompare(b.groupName);
  });

  const rankings: TuttiGroupRanking[] = [];
  let currentRank = 1;
  let prevVal: number | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    if (!item) continue;
    const currentVal = sortBy === 'round' ? item.roundScore : item.matchScore;

    if (i > 0 && prevVal !== null && currentVal !== prevVal) {
      currentRank = i + 1;
    }

    rankings.push({
      groupId: item.groupId,
      groupName: item.groupName,
      groupColor: item.groupColor,
      roundScore: item.roundScore,
      matchScore: item.matchScore,
      rank: currentRank,
      isTied: false,
    });

    prevVal = currentVal;
  }

  // Marcar banderas de empate: contar cuántos grupos tienen el mismo rango
  const countByRank = new Map<number, number>();
  for (const item of rankings) {
    countByRank.set(item.rank, (countByRank.get(item.rank) ?? 0) + 1);
  }
  for (const item of rankings) {
    item.isTied = (countByRank.get(item.rank) ?? 0) > 1;
  }

  return rankings;
}

/**
 * Genera un texto limpio y legible con el resumen de puntos por grupo para copiar al portapapeles.
 */
export function formatTuttiSummaryClipboard(
  matchName: string,
  rankings: TuttiGroupRanking[]
): string {
  const lines = [
    `🏆 Resumen de Tutti Frutti - ${matchName}`,
    '========================================',
  ];

  for (const r of rankings) {
    const medal = r.rank === 1 ? '🥇 ' : r.rank === 2 ? '🥈 ' : r.rank === 3 ? '🥉 ' : '   ';
    lines.push(
      `${medal}#${r.rank} ${r.groupName}: ${r.matchScore} pts (Ronda: +${r.roundScore})`
    );
  }

  lines.push('========================================');
  lines.push('Copiado desde Scoreboard Juvenil.');
  return lines.join('\n');
}
