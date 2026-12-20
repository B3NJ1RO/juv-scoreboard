import { describe, expect, it } from 'vitest';
import {
  SPANISH_ALPHABET,
  getRandomLetter,
  matchesStartingLetter,
  normalizeLetter,
} from '@/domain/tuttiFrutti/alphabet';

describe('Tutti Frutti - alfabeto español', () => {
  it('incluye las 27 letras del alfabeto español con la Ñ', () => {
    expect(SPANISH_ALPHABET).toHaveLength(27);
    expect(SPANISH_ALPHABET).toContain('Ñ');
    expect(SPANISH_ALPHABET).not.toContain('CH' as never);
    expect(SPANISH_ALPHABET).not.toContain('LL' as never);
    expect(new Set(SPANISH_ALPHABET).size).toBe(27);
  });

  it('getRandomLetter respeta las letras excluidas', () => {
    const allExceptEne = SPANISH_ALPHABET.filter((letter) => letter !== 'Ñ');
    expect(getRandomLetter(allExceptEne)).toBe('Ñ');
    expect(SPANISH_ALPHABET).toContain(getRandomLetter());
  });

  it('normaliza letras con tilde y conserva la Ñ', () => {
    expect(normalizeLetter('á')).toBe('A');
    expect(normalizeLetter(' é ')).toBe('E');
    expect(normalizeLetter('ñ')).toBe('Ñ');
    expect(normalizeLetter('n')).toBe('N');
  });

  it('compara la letra inicial de una respuesta con la letra de la ronda', () => {
    expect(matchesStartingLetter('Árbol', 'A')).toBe(true);
    expect(matchesStartingLetter('ñandú', 'Ñ')).toBe(true);
    expect(matchesStartingLetter('nube', 'Ñ')).toBe(false);
    expect(matchesStartingLetter('ballena', 'A')).toBe(false);
    expect(matchesStartingLetter('   ', 'A')).toBe(false);
  });
});
