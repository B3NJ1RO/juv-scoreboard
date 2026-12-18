import { describe, it, expect } from 'vitest';
import {
  PendingActionTracker,
  parseScoreInput,
  normalizeMovementReason,
  validateMovementReason,
  MAX_MOVEMENT_REASON_LENGTH,
} from '@/domain/scoring';
import { calculateGroupScores, executeUndoMovement } from '@/domain/scoring';
import type { Group, ScoreMovement } from '@/types';

describe('Administración - validación de entradas de puntuación', () => {
  it('acepta enteros positivos y negativos, incluidos valores personalizados', () => {
    expect(parseScoreInput('25')).toEqual({ valid: true, value: 25 });
    expect(parseScoreInput('-40')).toEqual({ valid: true, value: -40 });
    expect(parseScoreInput(10)).toEqual({ valid: true, value: 10 });
    expect(parseScoreInput('0')).toMatchObject({ valid: false });
    expect(parseScoreInput('-0')).toMatchObject({ valid: false });
  });

  it('rechaza decimales, texto vacío, caracteres inválidos y desbordes', () => {
    expect(parseScoreInput('1.5').valid).toBe(false);
    expect(parseScoreInput('').valid).toBe(false);
    expect(parseScoreInput('abc').valid).toBe(false);
    expect(parseScoreInput('12abc').valid).toBe(false);
    expect(parseScoreInput('2147483648').valid).toBe(false);
    expect(parseScoreInput('-2147483649').valid).toBe(false);
  });

  it('normaliza notas opcionales y valida su longitud máxima', () => {
    expect(normalizeMovementReason('   ')).toBeUndefined();
    expect(normalizeMovementReason('  Buen desempeño  ')).toBe('Buen desempeño');
    expect(validateMovementReason('')).toBeNull();
    expect(validateMovementReason('a'.repeat(MAX_MOVEMENT_REASON_LENGTH))).toBeNull();
    expect(validateMovementReason('a'.repeat(MAX_MOVEMENT_REASON_LENGTH + 1))).toContain(
      '300'
    );
  });
});

describe('Administración - concurrencia y prevención de doble reversión', () => {
  it('bloquea una segunda operación simultánea sobre la misma clave', () => {
    const tracker = new PendingActionTracker();

    expect(tracker.tryStart('undo:mov-1')).toBe(true);
    expect(tracker.tryStart('undo:mov-1')).toBe(false);
    expect(tracker.has('undo:mov-1')).toBe(true);

    tracker.finish('undo:mov-1');
    expect(tracker.tryStart('undo:mov-1')).toBe(true);
  });

  it('permite operaciones simultáneas autorizadas sobre claves distintas', () => {
    const tracker = new PendingActionTracker();

    expect(tracker.tryStart('score:group-1')).toBe(true);
    expect(tracker.tryStart('score:group-2')).toBe(true);
    expect(tracker.tryStart('bulk')).toBe(true);
    expect(tracker.tryStart('undo:mov-1')).toBe(true);
  });

  it('una segunda reversión secuencial del mismo movimiento falla', () => {
    const movement: ScoreMovement = {
      id: 'mov-1',
      groupId: 'group-1',
      points: 50,
      operationType: 'quick',
      responsibleUser: 'Helper',
      timestamp: '2026-12-18T10:00:00Z',
      undone: false,
    };

    const first = executeUndoMovement('mov-1', [movement], 'Admin');
    expect(first.undoneMovement.undone).toBe(true);
    expect(() =>
      executeUndoMovement('mov-1', first.updatedMovements, 'Admin')
    ).toThrow(/revertido previamente/i);
  });

  it('mantiene consistencia de puntuaciones con operaciones globales, negativos y reversión', () => {
    const groups: Group[] = [
      { id: 'g1', name: 'Uno', color: '#111111', isActive: true, score: 0 },
      { id: 'g2', name: 'Dos', color: '#222222', isActive: true, score: 0 },
      { id: 'g3', name: 'Tres', color: '#333333', isActive: true, score: 0 },
    ];

    const movements: ScoreMovement[] = [
      {
        id: 'm1',
        groupId: 'g1',
        points: 50,
        operationType: 'quick',
        responsibleUser: 'Helper',
        timestamp: '2026-12-18T10:00:00Z',
        undone: false,
      },
      {
        id: 'm2',
        groupId: 'g2',
        points: 50,
        operationType: 'bulk',
        responsibleUser: 'Helper',
        timestamp: '2026-12-18T10:00:00Z',
        undone: false,
      },
      {
        id: 'm3',
        groupId: 'g3',
        points: 50,
        operationType: 'bulk',
        responsibleUser: 'Helper',
        timestamp: '2026-12-18T10:00:00Z',
        undone: false,
      },
      {
        id: 'm4',
        groupId: 'g2',
        points: -100,
        operationType: 'custom',
        responsibleUser: 'Admin',
        timestamp: '2026-12-18T10:01:00Z',
        undone: false,
      },
    ];

    const beforeUndo = calculateGroupScores(groups, movements);
    expect(beforeUndo.get('g1')).toBe(50);
    expect(beforeUndo.get('g2')).toBe(-50);
    expect(beforeUndo.get('g3')).toBe(50);

    const { updatedMovements } = executeUndoMovement('m2', movements, 'Admin');
    const afterUndo = calculateGroupScores(groups, updatedMovements);
    expect(afterUndo.get('g1')).toBe(50);
    expect(afterUndo.get('g2')).toBe(-100);
    expect(afterUndo.get('g3')).toBe(50);
  });
});
