import { TUTTI_FRUTTI_SECTIONS_PER_ROUND } from '@/types/tuttiFrutti';

export const DEFAULT_TUTTI_FRUTTI_SECTIONS: string[] = [
  'Personajes del Antiguo Testamento',
  'Ciudades del Nuevo Testamento',
  'Nombres bíblicos',
  'Países',
  'Ciudades o Capitales',
  'Animales',
  'Frutas o Verduras',
  'Cosas u Objetos',
  'Libros de la Biblia',
  'Profesiones u Oficios',
  'Milagros o Parábolas',
  'Reyes o Profetas',
  'Colores',
  'Instrumentos musicales',
];

/**
 * Selecciona exactamente `count` secciones al azar de una lista de secciones disponibles.
 * Utiliza el algoritmo de Fisher-Yates para una distribución equitativa.
 */
export function selectRandomSections<T>(
  availableSections: readonly T[],
  count = TUTTI_FRUTTI_SECTIONS_PER_ROUND
): T[] {
  if (availableSections.length <= count) {
    return [...availableSections];
  }

  const pool = [...availableSections] as T[];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = pool[i] as T;
    pool[i] = pool[j] as T;
    pool[j] = temp;
  }

  return pool.slice(0, count);
}
