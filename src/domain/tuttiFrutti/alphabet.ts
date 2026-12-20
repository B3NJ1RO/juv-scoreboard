import { SPANISH_ALPHABET, type SpanishLetter } from '@/types/tuttiFrutti';

export { SPANISH_ALPHABET, type SpanishLetter };

export function getRandomLetter(excludedLetters: string[] = []): SpanishLetter {
  const normalizedExcluded = new Set(
    excludedLetters.map((letter) => letter.trim().toUpperCase())
  );
  const available = SPANISH_ALPHABET.filter(
    (letter) => !normalizedExcluded.has(letter)
  );
  const pool = available.length > 0 ? available : SPANISH_ALPHABET;
  const index = Math.floor(Math.random() * pool.length);
  return pool[index] as SpanishLetter;
}

export function normalizeLetter(letter: string): string {
  const trimmed = letter.trim().toUpperCase();
  if (trimmed === 'Ñ') return 'Ñ';
  return trimmed.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Valida si la primera letra de una palabra coincide con la letra esperada.
 * Se usa para mostrar una sugerencia visual/advertencia al operador durante la revisión.
 */
export function matchesStartingLetter(word: string, letter: string): boolean {
  const cleanWord = word.trim().toUpperCase();
  if (!cleanWord) return false;
  const target = normalizeLetter(letter);
  const first = normalizeLetter(cleanWord.charAt(0));
  return first === target;
}
