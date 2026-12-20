import { describe, expect, it } from 'vitest';
import {
  selectRandomSections,
} from '@/domain/tuttiFrutti/sections';
import { TUTTI_FRUTTI_SECTIONS_PER_ROUND } from '@/types/tuttiFrutti';

describe('Tutti Frutti - sorteo de secciones', () => {
  const available = Array.from({ length: 14 }, (_, index) => `Sección ${index + 1}`);

  it('elige exactamente 7 secciones distintas de la lista disponible', () => {
    const picked = selectRandomSections(available);
    expect(picked).toHaveLength(TUTTI_FRUTTI_SECTIONS_PER_ROUND);
    expect(new Set(picked).size).toBe(7);
    picked.forEach((section) => {
      expect(available).toContain(section);
    });
  });

  it('no modifica la lista original', () => {
    const original = [...available];
    selectRandomSections(available, 7);
    expect(available).toEqual(original);
  });

  it('devuelve todas las secciones si hay 7 o menos', () => {
    const short = ['Países', 'Animales', 'Colores'];
    expect(selectRandomSections(short, 7)).toEqual(short);
    expect(selectRandomSections(short, 7)).not.toBe(short);
  });
});
