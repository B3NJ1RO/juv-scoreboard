import type { Group, GroupValidationResult } from '@/types';
import { GROUP_CONSTRAINTS } from '@/utils';

export function validateGroupCount(count: number): GroupValidationResult {
  const errors: string[] = [];

  if (count < GROUP_CONSTRAINTS.MIN_GROUPS) {
    errors.push(
      `El sistema requiere un mínimo de ${GROUP_CONSTRAINTS.MIN_GROUPS} grupos (actualmente hay ${count}).`
    );
  }

  if (count > GROUP_CONSTRAINTS.MAX_GROUPS) {
    errors.push(
      `El sistema permite un máximo de ${GROUP_CONSTRAINTS.MAX_GROUPS} grupos (actualmente hay ${count}).`
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export function validateGroup(
  group: Partial<Group>,
  existingGroups: Group[] = []
): GroupValidationResult {
  const errors: string[] = [];

  // Validate ID
  if (!group.id || group.id.trim() === '') {
    errors.push('El grupo debe tener un identificador único válido.');
  }

  // Validate Name
  if (!group.name || group.name.trim() === '') {
    errors.push('El nombre del grupo no puede estar vacío.');
  } else {
    const isDuplicate = existingGroups.some(
      (g) => g.id !== group.id && g.name.trim().toLowerCase() === group.name!.trim().toLowerCase()
    );
    if (isDuplicate) {
      errors.push(`Ya existe otro grupo registrado con el nombre "${group.name}".`);
    }
  }

  // Validate Color
  const colorRegex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  if (!group.color || !colorRegex.test(group.color.trim())) {
    errors.push('El grupo debe tener un color hexadecimal válido (ej. #3b82f6).');
  }

  // Validate active status
  if (typeof group.isActive !== 'boolean') {
    errors.push('El estado activo del grupo debe ser booleano.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export function validateGroupCollection(groups: Group[]): GroupValidationResult {
  const errors: string[] = [];

  // Check count
  const countValidation = validateGroupCount(groups.length);
  if (!countValidation.isValid) {
    errors.push(...countValidation.errors);
  }

  // Check unique IDs
  const idSet = new Set<string>();
  const nameSet = new Set<string>();

  for (const group of groups) {
    if (idSet.has(group.id)) {
      errors.push(`Identificador duplicado detectado: "${group.id}".`);
    }
    idSet.add(group.id);

    const normalizedName = group.name.trim().toLowerCase();
    if (nameSet.has(normalizedName)) {
      errors.push(`Nombre de grupo duplicado detectado: "${group.name}".`);
    }
    nameSet.add(normalizedName);

    const singleValidation = validateGroup(group, groups);
    if (!singleValidation.isValid) {
      errors.push(...singleValidation.errors);
    }
  }

  return {
    isValid: errors.length === 0,
    errors: Array.from(new Set(errors)),
  };
}
