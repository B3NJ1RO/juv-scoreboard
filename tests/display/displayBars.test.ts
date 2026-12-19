import { describe, expect, it } from 'vitest';
import type { GroupRow, ScoreMovementRow } from '@/types/database';
import {
  buildGroupBarSegments,
  getDisplayGroupBars,
  getEpochMovements,
  getOrderedGroups,
  isMovementInEpoch,
  moveGroupInOrder,
} from '@/domain/display';

const makeGroup = (overrides: Partial<GroupRow> = {}): GroupRow => ({
  id: 'group-1',
  competition_id: 'competition-1',
  name: 'Fénix Radiante',
  color: '#c1a87d',
  is_active: true,
  display_order: 1,
  score: 0,
  created_at: '2026-12-19T18:00:00Z',
  updated_at: '2026-12-19T18:00:00Z',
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
  reason: null,
  created_by: 'operator-1',
  undone: false,
  undone_at: null,
  undone_by: null,
  related_movement_id: null,
  score_epoch: 0,
  created_at: '2026-12-19T20:00:00Z',
  ...overrides,
});

describe('Franjas de movimientos por grupo', () => {
  it('considera solo movimientos no revertidos de la ronda vigente', () => {
    const movement = makeMovement({ score_epoch: 2 });
    expect(isMovementInEpoch(movement, 2)).toBe(true);
    expect(isMovementInEpoch(movement, 1)).toBe(false);
    expect(isMovementInEpoch({ ...movement, undone: true }, 2)).toBe(false);

    const movements = [
      makeMovement({ id: 'a', score_epoch: 2 }),
      makeMovement({ id: 'b', score_epoch: 1 }),
      makeMovement({ id: 'c', score_epoch: 2, undone: true }),
    ];
    expect(getEpochMovements(movements, 2).map((item) => item.id)).toEqual(['a']);
  });

  it('reparte el ancho proporcional al valor absoluto de los puntos y suma 100 %', () => {
    const movements = [
      makeMovement({ id: 'pos-100', group_id: 'group-1', points: 100, created_at: '2026-12-19T20:01:00Z' }),
      makeMovement({ id: 'pos-10', group_id: 'group-1', points: 10, created_at: '2026-12-19T20:02:00Z' }),
      makeMovement({ id: 'neg-50', group_id: 'group-1', points: -50, created_at: '2026-12-19T20:03:00Z' }),
    ];

    const segments = buildGroupBarSegments(movements, 0).get('group-1') ?? [];

    expect(segments.map((segment) => segment.id)).toEqual([
      'pos-100',
      'pos-10',
      'neg-50',
    ]);
    expect(segments.map((segment) => segment.tone)).toEqual([
      'positive',
      'positive',
      'negative',
    ]);
    expect(segments[0]!.width).toBeCloseTo(62.5, 5);
    expect(segments[1]!.width).toBeCloseTo(6.25, 5);
    expect(segments[2]!.width).toBeCloseTo(31.25, 5);
    expect(segments.reduce((total, segment) => total + segment.width, 0)).toBeCloseTo(100, 5);
  });

  it('ignora movimientos de otras rondas y revertidos al calcular anchos', () => {
    const movements = [
      makeMovement({ id: 'vigente', group_id: 'group-1', points: 30, score_epoch: 1 }),
      makeMovement({ id: 'vieja', group_id: 'group-1', points: 70, score_epoch: 0 }),
      makeMovement({ id: 'deshecho', group_id: 'group-1', points: -20, score_epoch: 1, undone: true }),
    ];

    const segments = buildGroupBarSegments(movements, 1).get('group-1') ?? [];

    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ id: 'vigente', tone: 'positive' });
    expect(segments[0]!.width).toBeCloseTo(100, 5);
  });

  it('deja sin segmentos a los grupos sin movimientos en la ronda', () => {
    const groups = [makeGroup(), makeGroup({ id: 'group-2', name: 'Titanes', display_order: 2 })];
    const movements = [makeMovement({ id: 'm1', group_id: 'group-1', points: 10 })];
    const bars = getDisplayGroupBars(groups, movements, 0);

    expect(bars[0]!.segments).toHaveLength(1);
    expect(bars[0]!.hasMovements).toBe(true);
    expect(bars[1]!.segments).toEqual([]);
    expect(bars[1]!.hasMovements).toBe(false);
  });

  it('no expone valores numéricos de puntos en los segmentos', () => {
    const movements = [makeMovement({ id: 'm1', group_id: 'group-1', points: 100 })];
    const segments = buildGroupBarSegments(movements, 0).get('group-1') ?? [];

    expect(Object.keys(segments[0]!).sort()).toEqual(['id', 'tone', 'width']);
  });
});

describe('Orden estático de grupos en /display', () => {
  const groups = [
    makeGroup({ id: 'g3', display_order: 3, score: 500 }),
    makeGroup({ id: 'g1', display_order: 1, score: 0 }),
    makeGroup({ id: 'g4', display_order: 4, score: 900, is_active: false }),
    makeGroup({ id: 'g2', display_order: 2, score: 50 }),
  ];

  it('ordena por display_order y nunca por puntos', () => {
    const bars = getDisplayGroupBars(groups, [], 0);
    expect(bars.map((item) => item.group.id)).toEqual(['g1', 'g2', 'g3']);
    expect(getOrderedGroups(groups).map((group) => group.id)).toEqual([
      'g1',
      'g2',
      'g3',
      'g4',
    ]);
  });

  it('mueve un grupo una posición arriba o abajo sin salir de los límites', () => {
    expect(moveGroupInOrder(groups, 'g2', 'up').map((group) => group.id)).toEqual([
      'g2',
      'g1',
      'g3',
      'g4',
    ]);
    expect(moveGroupInOrder(groups, 'g2', 'down').map((group) => group.id)).toEqual([
      'g1',
      'g3',
      'g2',
      'g4',
    ]);
    expect(moveGroupInOrder(groups, 'g1', 'up').map((group) => group.id)).toEqual([
      'g1',
      'g2',
      'g3',
      'g4',
    ]);
    expect(moveGroupInOrder(groups, 'g4', 'down').map((group) => group.id)).toEqual([
      'g1',
      'g2',
      'g3',
      'g4',
    ]);
  });
});
