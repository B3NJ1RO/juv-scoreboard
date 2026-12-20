import { describe, expect, it } from 'vitest';
import {
  calculateTuttiRanking,
  formatTuttiSummaryClipboard,
} from '@/domain/tuttiFrutti/scoring';

describe('Tutti Frutti - ranking y resumen manual', () => {
  const scores = [
    { groupId: 'a', groupName: 'Aurora', groupColor: '#111111', roundScore: 100, matchScore: 300 },
    { groupId: 'b', groupName: 'Brillo', groupColor: '#222222', roundScore: 200, matchScore: 150 },
    { groupId: 'c', groupName: 'Cielo', groupColor: '#333333', roundScore: 100, matchScore: 400 },
    { groupId: 'd', groupName: 'Duna', groupColor: '#444444', roundScore: 50, matchScore: 200 },
  ];

  it('ordena por puntuación de ronda y asigna puestos de competencia con empates', () => {
    const ranking = calculateTuttiRanking(scores, 'round');
    expect(ranking.map((item) => item.groupName)).toEqual([
      'Brillo',
      'Aurora',
      'Cielo',
      'Duna',
    ]);
    expect(ranking.map((item) => item.rank)).toEqual([1, 2, 2, 4]);
    expect(ranking.find((item) => item.groupName === 'Aurora')?.isTied).toBe(true);
    expect(ranking.find((item) => item.groupName === 'Cielo')?.isTied).toBe(true);
    expect(ranking.find((item) => item.groupName === 'Brillo')?.isTied).toBe(false);
    expect(ranking.find((item) => item.groupName === 'Duna')?.isTied).toBe(false);
  });

  it('permite ordenar por acumulado de partida', () => {
    const ranking = calculateTuttiRanking(scores, 'match');
    expect(ranking.map((item) => item.groupName)).toEqual([
      'Cielo',
      'Aurora',
      'Duna',
      'Brillo',
    ]);
    expect(ranking.map((item) => item.matchScore)).toEqual([400, 300, 200, 150]);
  });

  it('devuelve lista vacía sin grupos', () => {
    expect(calculateTuttiRanking([], 'round')).toEqual([]);
  });

  it('genera un texto legible para copiar el resumen al marcador general', () => {
    const ranking = calculateTuttiRanking(scores, 'match');
    const summary = formatTuttiSummaryClipboard('Partida Final', ranking);
    expect(summary).toContain('Resumen de Tutti Frutti - Partida Final');
    expect(summary).toContain('#1 Cielo: 400 pts');
    expect(summary).toContain('#2 Aurora: 300 pts');
    expect(summary).toContain('#3 Duna: 200 pts');
    expect(summary).toContain('#4 Brillo: 150 pts');
  });
});
