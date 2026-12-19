import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  GroupRow,
} from '@/types/database';

export interface CeremonyStanding {
  groupId: string;
  groupName: string;
  groupColor: string;
  score: number;
  rank: number;
  isTied: boolean;
  tiedWithGroupIds: string[];
  publicationId?: string;
  publishedAt?: string;
}

export interface CeremonyPodium {
  first: CeremonyStanding[];
  second: CeremonyStanding[];
  third: CeremonyStanding[];
  all: CeremonyStanding[];
}

export type CeremonyPodiumRank = 1 | 2 | 3;

export interface CeremonyRevealStep {
  rank: CeremonyPodiumRank;
  entries: CeremonyStanding[];
}

export const CEREMONY_REVEAL_ORDER: CeremonyPodiumRank[] = [3, 2, 1];

function compareStandings(
  a: CeremonyStanding,
  b: CeremonyStanding
): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.score !== b.score) return b.score - a.score;
  return a.groupName.localeCompare(b.groupName);
}

/**
 * Calcula la clasificación de vista previa (no publicada) desde los grupos
 * activos usando la regla de competencia 1-2-2-4 / 1-1-3.
 */
export function buildCeremonyStandingsFromGroups(
  groups: GroupRow[]
): CeremonyStanding[] {
  const activeGroups = groups
    .filter((group) => group.is_active)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });

  const standings: CeremonyStanding[] = [];

  activeGroups.forEach((group, index) => {
    const previous = index > 0 ? activeGroups[index - 1] : undefined;
    const rank =
      previous && previous.score === group.score
        ? standings[index - 1]!.rank
        : index + 1;
    const tiedWithGroupIds = activeGroups
      .filter(
        (other) => other.id !== group.id && other.score === group.score
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((other) => other.id);

    standings.push({
      groupId: group.id,
      groupName: group.name,
      groupColor: group.color,
      score: group.score,
      rank,
      isTied: tiedWithGroupIds.length > 0,
      tiedWithGroupIds,
    });
  });

  return standings;
}

/**
 * Convierte las filas inmutables de `competition_results` en posiciones de
 * ceremonia. No consulta `groups`, por lo que cambios posteriores de nombre,
 * color o puntuación no alteran una publicación existente.
 */
export function buildCeremonyStandingsFromResults(
  results: CompetitionResultRow[]
): CeremonyStanding[] {
  return results
    .map((result) => ({
      groupId: result.group_id,
      groupName: result.group_name,
      groupColor: result.group_color,
      score: result.final_score,
      rank: result.rank,
      isTied: result.is_tied,
      tiedWithGroupIds: [...result.tied_with_group_ids],
      publicationId: result.publication_id,
      publishedAt: result.published_at,
    }))
    .sort(compareStandings);
}

export function buildCeremonyPodium(
  standings: CeremonyStanding[]
): CeremonyPodium {
  const sorted = [...standings].sort(compareStandings);
  return {
    first: sorted.filter((entry) => entry.rank === 1),
    second: sorted.filter((entry) => entry.rank === 2),
    third: sorted.filter((entry) => entry.rank === 3),
    all: sorted,
  };
}

/**
 * Ordena la secuencia de revelación: tercer puesto, segundo puesto, primer
 * puesto. Omite posiciones inexistentes (por ejemplo, un empate en el primer
 * puesto elimina el segundo puesto y pasa de tercero a primero).
 */
export function getCeremonyRevealSteps(
  podium: CeremonyPodium
): CeremonyRevealStep[] {
  const steps: CeremonyRevealStep[] = [];
  for (const rank of CEREMONY_REVEAL_ORDER) {
    const entries =
      rank === 1 ? podium.first : rank === 2 ? podium.second : podium.third;
    if (entries.length > 0) {
      steps.push({ rank, entries });
    }
  }
  return steps;
}

export function getCeremonyRankLabel(rank: number): string {
  switch (rank) {
    case 1:
      return '1.er puesto';
    case 2:
      return '2.º puesto';
    case 3:
      return '3.er puesto';
    default:
      return `${rank}.º puesto`;
  }
}

export function getCeremonyRankShortLabel(rank: number): string {
  switch (rank) {
    case 1:
      return '1°';
    case 2:
      return '2°';
    case 3:
      return '3°';
    default:
      return `${rank}°`;
  }
}

function makeSnapshotId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export interface CreateCeremonySnapshotParams {
  competitionId: string;
  standings: CeremonyStanding[];
  existingPublications: CompetitionResultPublicationRow[];
  publishedBy: string | null;
  publishedAt?: string;
  makeId?: (prefix: string) => string;
}

export interface CeremonySnapshot {
  publication: CompetitionResultPublicationRow;
  results: CompetitionResultRow[];
}

/**
 * Crea una copia inmutable de la clasificación para modo demo y pruebas de
 * persistencia. El resultado no referencia objetos mutables de los grupos.
 */
export function createCeremonySnapshot(
  params: CreateCeremonySnapshotParams
): CeremonySnapshot {
  const generateId = params.makeId ?? makeSnapshotId;
  const publishedAt = params.publishedAt ?? new Date().toISOString();
  const publicationNumber =
    params.existingPublications.reduce(
      (max, publication) => Math.max(max, publication.publication_number),
      0
    ) + 1;
  const publicationId = generateId('pub');
  const results: CompetitionResultRow[] = params.standings.map((standing) => ({
    id: generateId('res'),
    publication_id: publicationId,
    competition_id: params.competitionId,
    group_id: standing.groupId,
    group_name: standing.groupName,
    group_color: standing.groupColor,
    final_score: standing.score,
    rank: standing.rank,
    is_tied: standing.isTied,
    tied_with_group_ids: [...standing.tiedWithGroupIds],
    published_at: publishedAt,
    created_at: publishedAt,
  }));

  return {
    publication: {
      id: publicationId,
      competition_id: params.competitionId,
      publication_number: publicationNumber,
      results_count: results.length,
      published_by: params.publishedBy,
      published_at: publishedAt,
      created_at: publishedAt,
    },
    results,
  };
}
