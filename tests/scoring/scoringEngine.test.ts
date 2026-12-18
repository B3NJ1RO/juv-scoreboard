import { describe, it, expect } from 'vitest';
import type { Group, ScoreMovement } from '@/types';
import {
  createScoreMovement,
  createQuickScoreMovement,
  createBulkScoreMovements,
  calculateGroupScores,
  calculateStandings,
  validateUndoMovement,
  executeUndoMovement,
} from '@/domain/scoring/scoringEngine';

describe('Scoring Engine - Domain Logic', () => {
  const mockGroups: Group[] = [
    { id: 'g1', name: 'Leones', color: '#eab308', isActive: true, score: 0 },
    { id: 'g2', name: 'Águilas', color: '#3b82f6', isActive: true, score: 0 },
    { id: 'g3', name: 'Tigres', color: '#f97316', isActive: true, score: 0 },
    { id: 'g4', name: 'Lobos', color: '#ef4444', isActive: true, score: 0 },
    { id: 'g5', name: 'Osos', color: '#10b981', isActive: true, score: 0 },
    { id: 'g6', name: 'Halcones', color: '#8b5cf6', isActive: true, score: 0 },
  ];

  describe('1. Operaciones de Puntos (Rápidas y Personalizadas)', () => {
    it('debe crear movimientos rápidos positivos de 10, 50 y 100 puntos', () => {
      const mov10 = createQuickScoreMovement('g1', 10, 'Admin');
      const mov50 = createQuickScoreMovement('g1', 50, 'Admin');
      const mov100 = createQuickScoreMovement('g1', 100, 'Admin');

      expect(mov10.points).toBe(10);
      expect(mov10.operationType).toBe('quick');
      expect(mov50.points).toBe(50);
      expect(mov100.points).toBe(100);
      expect(mov10.undone).toBe(false);
    });

    it('debe crear movimientos rápidos negativos de -10, -50 y -100 puntos', () => {
      const movNeg10 = createQuickScoreMovement('g1', -10, 'Admin');
      const movNeg50 = createQuickScoreMovement('g1', -50, 'Admin');
      const movNeg100 = createQuickScoreMovement('g1', -100, 'Admin');

      expect(movNeg10.points).toBe(-10);
      expect(movNeg50.points).toBe(-50);
      expect(movNeg100.points).toBe(-100);
    });

    it('debe permitir valores personalizados tanto positivos como negativos', () => {
      const movCustomPos = createScoreMovement({
        groupId: 'g1',
        points: 75,
        responsibleUser: 'Superadmin',
      });
      const movCustomNeg = createScoreMovement({
        groupId: 'g1',
        points: -35,
        responsibleUser: 'Superadmin',
      });

      expect(movCustomPos.points).toBe(75);
      expect(movCustomPos.operationType).toBe('custom');
      expect(movCustomNeg.points).toBe(-35);
    });

    it('no debe exigir motivos ni justificaciones (Requisito 9)', () => {
      const movSinMotivo = createScoreMovement({
        groupId: 'g1',
        points: 50,
        responsibleUser: 'Helper',
      });

      expect(movSinMotivo.reason).toBeUndefined();
      expect(movSinMotivo.points).toBe(50);
      expect(movSinMotivo.responsibleUser).toBe('Helper');
    });
  });

  describe('2. Puntuaciones Negativas y Sin Saldo Mínimo (Requisito 5)', () => {
    it('debe permitir que un grupo inicie con 0 y baje a puntuaciones negativas sin límite', () => {
      const movements: ScoreMovement[] = [
        createScoreMovement({ groupId: 'g1', points: -50, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g1', points: -100, responsibleUser: 'Admin' }),
      ];

      const scores = calculateGroupScores(mockGroups, movements);
      expect(scores.get('g1')).toBe(-150);
    });

    it('debe calcular correctamente saldos que oscilan entre positivos y negativos', () => {
      const movements: ScoreMovement[] = [
        createScoreMovement({ groupId: 'g2', points: 100, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g2', points: -150, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g2', points: 20, responsibleUser: 'Admin' }),
      ];

      const scores = calculateGroupScores(mockGroups, movements);
      expect(scores.get('g2')).toBe(-30);
    });
  });

  describe('3. Operaciones Globales en Lote (Bulk) (Requisito 4)', () => {
    it('debe aplicar puntos a todos los grupos simultáneamente', () => {
      const bulkMovements = createBulkScoreMovements({
        groups: mockGroups,
        points: 50,
        responsibleUser: 'Superadmin',
        reason: 'Bonus general de bienvenida',
      });

      expect(bulkMovements).toHaveLength(mockGroups.length);
      expect(bulkMovements.every((m) => m.points === 50)).toBe(true);
      expect(bulkMovements.every((m) => m.operationType === 'bulk')).toBe(true);

      const scores = calculateGroupScores(mockGroups, bulkMovements);
      for (const group of mockGroups) {
        expect(scores.get(group.id)).toBe(50);
      }
    });

    it('debe permitir aplicar penalizaciones globales negativas a todos los grupos', () => {
      const bulkPenalties = createBulkScoreMovements({
        groups: mockGroups,
        points: -20,
        responsibleUser: 'Superadmin',
      });

      const scores = calculateGroupScores(mockGroups, bulkPenalties);
      for (const group of mockGroups) {
        expect(scores.get(group.id)).toBe(-20);
      }
    });
  });

  describe('4. Cálculo Automático de Puntuaciones y Clasificación (Requisito 6)', () => {
    it('debe calcular la sumatoria de movimientos activos omitiendo los movimientos revertidos', () => {
      const m1 = createScoreMovement({ groupId: 'g1', points: 100, responsibleUser: 'Admin' });
      const m2 = createScoreMovement({ groupId: 'g1', points: 50, responsibleUser: 'Admin' });
      const m3Revertido: ScoreMovement = {
        ...createScoreMovement({ groupId: 'g1', points: 200, responsibleUser: 'Admin' }),
        undone: true,
      };

      const scores = calculateGroupScores(mockGroups, [m1, m2, m3Revertido]);
      expect(scores.get('g1')).toBe(150); // 100 + 50 (ignora los 200 revertidos)
    });
  });

  describe('5. Resolución de Empates (Requisito 7)', () => {
    it('debe resolver empate en el primer lugar compartiendo rango 1 y saltando al rango 3 (1, 1, 3)', () => {
      const movements: ScoreMovement[] = [
        createScoreMovement({ groupId: 'g1', points: 500, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g2', points: 500, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g3', points: 300, responsibleUser: 'Admin' }),
      ];

      const standings = calculateStandings(mockGroups.slice(0, 3), movements);

      expect(standings[0]!.rank).toBe(1);
      expect(standings[0]!.isTied).toBe(true);
      expect(standings[1]!.rank).toBe(1);
      expect(standings[1]!.isTied).toBe(true);

      // Tercer grupo debe tener rango 3, NO rango 2 (clasificación deportiva estándar 1-1-3)
      expect(standings[2]!.rank).toBe(3);
      expect(standings[2]!.isTied).toBe(false);
    });

    it('debe resolver empate en posiciones intermedias (1, 2, 2, 4)', () => {
      const movements: ScoreMovement[] = [
        createScoreMovement({ groupId: 'g1', points: 600, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g2', points: 400, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g3', points: 400, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g4', points: 200, responsibleUser: 'Admin' }),
      ];

      const standings = calculateStandings(mockGroups.slice(0, 4), movements);

      expect(standings[0]!.rank).toBe(1);
      expect(standings[0]!.isTied).toBe(false);

      expect(standings[1]!.rank).toBe(2);
      expect(standings[1]!.isTied).toBe(true);
      expect(standings[2]!.rank).toBe(2);
      expect(standings[2]!.isTied).toBe(true);

      expect(standings[3]!.rank).toBe(4);
      expect(standings[3]!.isTied).toBe(false);
    });

    it('debe incluir los IDs de los grupos con los que empata en tiedWithGroupIds', () => {
      const movements: ScoreMovement[] = [
        createScoreMovement({ groupId: 'g1', points: 350, responsibleUser: 'Admin' }),
        createScoreMovement({ groupId: 'g2', points: 350, responsibleUser: 'Admin' }),
      ];

      const standings = calculateStandings(mockGroups.slice(0, 2), movements);

      const g1Standing = standings.find((s) => s.group.id === 'g1');
      const g2Standing = standings.find((s) => s.group.id === 'g2');

      expect(g1Standing?.tiedWithGroupIds).toContain('g2');
      expect(g2Standing?.tiedWithGroupIds).toContain('g1');
    });
  });

  describe('6. Lógica para Deshacer Movimientos con Validación (Requisito 8)', () => {
    it('debe validar y permitir deshacer un movimiento existente y no revertido', () => {
      const movement = createScoreMovement({ groupId: 'g1', points: 50, responsibleUser: 'Admin' });
      const movements = [movement];

      const validation = validateUndoMovement(movement.id, movements);
      expect(validation.canUndo).toBe(true);
      expect(validation.movement).toBeDefined();

      const result = executeUndoMovement(movement.id, movements, 'Superadmin (Joel)');
      expect(result.undoneMovement.undone).toBe(true);
      expect(result.undoneMovement.undoneBy).toBe('Superadmin (Joel)');
      expect(result.undoneMovement.undoneAt).toBeDefined();

      // Verificar que el cálculo de puntos refleja inmediatamente la reversión
      const scoresAfterUndo = calculateGroupScores(mockGroups, result.updatedMovements);
      expect(scoresAfterUndo.get('g1')).toBe(0);
    });

    it('debe rechazar intentar deshacer un movimiento inexistente', () => {
      const movements: ScoreMovement[] = [];
      const validation = validateUndoMovement('id-inexistente', movements);

      expect(validation.canUndo).toBe(false);
      expect(validation.error).toContain('No se encontró ningún movimiento');

      expect(() => executeUndoMovement('id-inexistente', movements, 'Admin')).toThrow();
    });

    it('debe rechazar intentar deshacer un movimiento que ya fue revertido previamente', () => {
      const movement = createScoreMovement({ groupId: 'g1', points: 50, responsibleUser: 'Admin' });
      const initialMovements = [movement];

      const firstUndo = executeUndoMovement(movement.id, initialMovements, 'Admin');

      // Intentar deshacer por segunda vez
      const secondValidation = validateUndoMovement(movement.id, firstUndo.updatedMovements);
      expect(secondValidation.canUndo).toBe(false);
      expect(secondValidation.error).toContain('ya fue revertido previamente');

      expect(() => executeUndoMovement(movement.id, firstUndo.updatedMovements, 'Admin')).toThrow();
    });
  });
});
