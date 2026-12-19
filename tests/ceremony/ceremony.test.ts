import { describe, expect, it } from 'vitest';
import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  GroupRow,
} from '@/types/database';
import {
  buildCeremonyPodium,
  buildCeremonyStandingsFromGroups,
  buildCeremonyStandingsFromResults,
  createCeremonySnapshot,
  getCeremonyRankLabel,
  getCeremonyRankShortLabel,
  getCeremonyRevealSteps,
} from '@/domain/ceremony';

const makeGroup = (overrides: Partial<GroupRow> = {}): GroupRow => ({
  id: 'group-1',
  competition_id: 'competition-1',
  name: 'Aurora',
  color: '#f97316',
  is_active: true,
  display_order: 1,
  score: 0,
  created_at: '2026-12-19T18:00:00Z',
  updated_at: '2026-12-19T18:00:00Z',
  ...overrides,
});

const makePublication = (
  overrides: Partial<CompetitionResultPublicationRow> = {}
): CompetitionResultPublicationRow => ({
  id: 'pub-1',
  competition_id: 'competition-1',
  publication_number: 1,
  results_count: 6,
  published_by: 'operator-1',
  published_at: '2026-12-19T21:00:00Z',
  created_at: '2026-12-19T21:00:00Z',
  ...overrides,
});

const makeResult = (
  overrides: Partial<CompetitionResultRow> = {}
): CompetitionResultRow => ({
  id: 'result-1',
  publication_id: 'pub-1',
  competition_id: 'competition-1',
  group_id: 'group-1',
  group_name: 'Aurora',
  group_color: '#f97316',
  final_score: 500,
  rank: 1,
  is_tied: false,
  tied_with_group_ids: [],
  published_at: '2026-12-19T21:00:00Z',
  created_at: '2026-12-19T21:00:00Z',
  ...overrides,
});

const groupsWithTies: GroupRow[] = [
  makeGroup({ id: 'g-faro', name: 'Faro', score: 100, display_order: 6 }),
  makeGroup({ id: 'g-duna', name: 'Duna', score: 300, display_order: 4 }),
  makeGroup({ id: 'g-aurora', name: 'Aurora', score: 500, display_order: 1 }),
  makeGroup({ id: 'g-coral', name: 'Coral', score: 300, display_order: 3 }),
  makeGroup({ id: 'g-brisa', name: 'Brisa', score: 500, display_order: 2 }),
  makeGroup({ id: 'g-eclipse', name: 'Eclipse', score: 300, display_order: 5 }),
  makeGroup({
    id: 'g-inactivo',
    name: 'Inactivo',
    score: 999,
    is_active: false,
    display_order: 7,
  }),
];

describe('Ceremonia - clasificación definitiva y empates', () => {
  it('calcula ranking de competencia 1-1-3-3-3-6 e ignora grupos inactivos', () => {
    const standings = buildCeremonyStandingsFromGroups(groupsWithTies);

    expect(standings.map((entry) => entry.groupId)).toEqual([
      'g-aurora',
      'g-brisa',
      'g-coral',
      'g-duna',
      'g-eclipse',
      'g-faro',
    ]);
    expect(standings.map((entry) => entry.rank)).toEqual([1, 1, 3, 3, 3, 6]);
    expect(standings.some((entry) => entry.groupId === 'g-inactivo')).toBe(false);

    const aurora = standings[0]!;
    expect(aurora.isTied).toBe(true);
    expect(aurora.tiedWithGroupIds).toEqual(['g-brisa']);

    const coral = standings[2]!;
    expect(coral.isTied).toBe(true);
    expect(coral.tiedWithGroupIds).toEqual(['g-duna', 'g-eclipse']);
    expect(standings[5]!.isTied).toBe(false);
    expect(standings[5]!.tiedWithGroupIds).toEqual([]);
  });

  it('soporta empate en el segundo puesto con salto de posición 1-2-2-4', () => {
    const standings = buildCeremonyStandingsFromGroups([
      makeGroup({ id: 'g1', name: 'Uno', score: 400 }),
      makeGroup({ id: 'g2', name: 'Dos', score: 300 }),
      makeGroup({ id: 'g3', name: 'Tres', score: 300 }),
      makeGroup({ id: 'g4', name: 'Cuatro', score: 100 }),
    ]);

    expect(standings.map((entry) => entry.rank)).toEqual([1, 2, 2, 4]);
    expect(standings.map((entry) => entry.isTied)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('construye el podio y la secuencia 3° -> 2° -> 1° omitiendo posiciones vacías', () => {
    const podium = buildCeremonyPodium(
      buildCeremonyStandingsFromGroups(groupsWithTies)
    );

    expect(podium.first.map((entry) => entry.groupName)).toEqual([
      'Aurora',
      'Brisa',
    ]);
    expect(podium.second).toEqual([]);
    expect(podium.third.map((entry) => entry.groupName)).toEqual([
      'Coral',
      'Duna',
      'Eclipse',
    ]);

    const steps = getCeremonyRevealSteps(podium);
    expect(steps.map((step) => step.rank)).toEqual([3, 1]);
    expect(steps[0]!.entries.map((entry) => entry.groupName)).toEqual([
      'Coral',
      'Duna',
      'Eclipse',
    ]);
    expect(steps[1]!.entries).toHaveLength(2);
  });

  it('revela tercero, segundo y primero cuando los tres puestos existen', () => {
    const podium = buildCeremonyPodium(
      buildCeremonyStandingsFromGroups([
        makeGroup({ id: 'g1', name: 'Oro', score: 900 }),
        makeGroup({ id: 'g2', name: 'Plata', score: 700 }),
        makeGroup({ id: 'g3', name: 'Bronce', score: 500 }),
        makeGroup({ id: 'g4', name: 'Cuarto', score: 300 }),
      ])
    );

    expect(getCeremonyRevealSteps(podium).map((step) => step.rank)).toEqual([
      3, 2, 1,
    ]);
  });

  it('lee posiciones publicadas desde la instantánea sin depender de groups', () => {
    const results: CompetitionResultRow[] = [
      makeResult({
        id: 'r4',
        group_id: 'g4',
        group_name: 'Cuarto Histórico',
        group_color: '#22c55e',
        final_score: 120,
        rank: 4,
      }),
      makeResult({
        id: 'r2',
        group_id: 'g2',
        group_name: 'Plata',
        group_color: '#38bdf8',
        final_score: 400,
        rank: 2,
        is_tied: true,
        tied_with_group_ids: ['g3'],
      }),
      makeResult({
        id: 'r1',
        group_id: 'g1',
        group_name: 'Oro',
        group_color: '#fbbf24',
        final_score: 600,
        rank: 1,
      }),
      makeResult({
        id: 'r3',
        group_id: 'g3',
        group_name: 'Bronce',
        group_color: '#f97316',
        final_score: 400,
        rank: 2,
        is_tied: true,
        tied_with_group_ids: ['g2'],
      }),
    ];

    const standings = buildCeremonyStandingsFromResults(results);

    expect(standings.map((entry) => entry.rank)).toEqual([1, 2, 2, 4]);
    expect(standings.map((entry) => entry.groupId)).toEqual([
      'g1',
      'g3',
      'g2',
      'g4',
    ]);
    expect(standings[0]).toMatchObject({
      groupId: 'g1',
      groupName: 'Oro',
      score: 600,
      publicationId: 'pub-1',
    });
    expect(
      standings.find((entry) => entry.groupId === 'g2')?.tiedWithGroupIds
    ).toEqual(['g3']);
  });
});

describe('Ceremonia - publicación inmutable e historial', () => {
  it('crea una copia independiente con número de versión y empates congelados', () => {
    const standings = buildCeremonyStandingsFromGroups(groupsWithTies);
    let counter = 0;
    const makeId = (prefix: string) => {
      counter += 1;
      return `${prefix}-${counter}`;
    };

    const existing = [makePublication({ id: 'pub-old', publication_number: 2 })];
    const snapshot = createCeremonySnapshot({
      competitionId: 'competition-1',
      standings,
      existingPublications: existing,
      publishedBy: 'admin-1',
      publishedAt: '2026-12-19T21:30:00Z',
      makeId,
    });

    expect(snapshot.publication).toMatchObject({
      id: 'pub-1',
      competition_id: 'competition-1',
      publication_number: 3,
      results_count: 6,
      published_by: 'admin-1',
      published_at: '2026-12-19T21:30:00Z',
    });
    expect(snapshot.results).toHaveLength(6);

    const auroraRow = snapshot.results.find((row) => row.group_id === 'g-aurora')!;
    expect(auroraRow).toMatchObject({
      group_name: 'Aurora',
      group_color: '#f97316',
      final_score: 500,
      rank: 1,
      is_tied: true,
    });
    expect(auroraRow.tied_with_group_ids).toEqual(['g-brisa']);
    expect(auroraRow.tied_with_group_ids).not.toBe(
      standings[0]!.tiedWithGroupIds
    );

    // Mutar la fuente o publicar nuevas puntuaciones no altera la copia.
    standings[0]!.groupName = 'Nombre mutado';
    standings[0]!.score = 99999;
    standings[0]!.tiedWithGroupIds.push('g-faro');

    const publishedAurora = snapshot.results.find(
      (row) => row.group_id === 'g-aurora'
    )!;
    expect(publishedAurora.group_name).toBe('Aurora');
    expect(publishedAurora.final_score).toBe(500);
    expect(publishedAurora.tied_with_group_ids).toEqual(['g-brisa']);
  });

  it('mantiene versiones previas intactas al publicar tras nuevas puntuaciones', () => {
    const firstSnapshot = createCeremonySnapshot({
      competitionId: 'competition-1',
      standings: buildCeremonyStandingsFromGroups(groupsWithTies),
      existingPublications: [],
      publishedBy: 'admin-1',
      publishedAt: '2026-12-19T21:00:00Z',
      makeId: (prefix) => `${prefix}-v1`,
    });

    const updatedGroups = groupsWithTies.map((group) =>
      group.id === 'g-faro' ? { ...group, score: 800 } : group
    );
    const secondSnapshot = createCeremonySnapshot({
      competitionId: 'competition-1',
      standings: buildCeremonyStandingsFromGroups(updatedGroups),
      existingPublications: [firstSnapshot.publication],
      publishedBy: 'admin-2',
      publishedAt: '2026-12-19T21:10:00Z',
      makeId: (prefix) => `${prefix}-v2`,
    });

    expect(secondSnapshot.publication.publication_number).toBe(2);
    expect(firstSnapshot.publication.publication_number).toBe(1);

    const firstFaro = firstSnapshot.results.find(
      (row) => row.group_id === 'g-faro'
    )!;
    const secondFaro = secondSnapshot.results.find(
      (row) => row.group_id === 'g-faro'
    )!;
    expect(firstFaro.final_score).toBe(100);
    expect(firstFaro.rank).toBe(6);
    expect(secondFaro.final_score).toBe(800);
    expect(secondFaro.rank).toBe(1);
  });

  it('expone etiquetas legibles de puesto', () => {
    expect(getCeremonyRankLabel(1)).toBe('1.er puesto');
    expect(getCeremonyRankLabel(2)).toBe('2.º puesto');
    expect(getCeremonyRankLabel(3)).toBe('3.er puesto');
    expect(getCeremonyRankLabel(4)).toBe('4.º puesto');
    expect(getCeremonyRankShortLabel(1)).toBe('1°');
    expect(getCeremonyRankShortLabel(3)).toBe('3°');
  });
});
