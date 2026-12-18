import { describe, it, expect } from 'vitest';
import type { Group } from '@/types';
import {
  validateGroupCount,
  validateGroup,
  validateGroupCollection,
} from '@/domain/group/groupValidator';

describe('Group Validator - Domain Rules', () => {
  describe('Validación de Cantidad de Grupos (Requisito 2: 6 a 10 grupos)', () => {
    it('debe rechazar colecciones con menos de 6 grupos', () => {
      expect(validateGroupCount(0).isValid).toBe(false);
      expect(validateGroupCount(5).isValid).toBe(false);
    });

    it('debe aceptar colecciones dentro del rango permitido (6 a 10 grupos)', () => {
      expect(validateGroupCount(6).isValid).toBe(true);
      expect(validateGroupCount(7).isValid).toBe(true);
      expect(validateGroupCount(8).isValid).toBe(true);
      expect(validateGroupCount(9).isValid).toBe(true);
      expect(validateGroupCount(10).isValid).toBe(true);
    });

    it('debe rechazar colecciones con más de 10 grupos', () => {
      expect(validateGroupCount(11).isValid).toBe(false);
      expect(validateGroupCount(15).isValid).toBe(false);
    });
  });

  describe('Validación de Grupos Individuales (Requisito 1: ID, Nombre, Color, Estado Activo)', () => {
    it('debe aceptar un grupo válido con todos sus campos requeridos', () => {
      const validGroup: Group = {
        id: 'grp-test',
        name: 'Cobras Doradas',
        color: '#eab308',
        isActive: true,
        score: 0,
      };

      const result = validateGroup(validGroup);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('debe rechazar grupos con nombres vacíos o solo espacios', () => {
      const invalidGroup: Group = {
        id: 'grp-test',
        name: '   ',
        color: '#eab308',
        isActive: true,
        score: 0,
      };

      const result = validateGroup(invalidGroup);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('El nombre del grupo no puede estar vacío.');
    });

    it('debe rechazar grupos con colores en formato incorrecto', () => {
      const invalidColor: Group = {
        id: 'grp-test',
        name: 'Lobos',
        color: 'rojo-brillante',
        isActive: true,
        score: 0,
      };

      const result = validateGroup(invalidColor);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('El grupo debe tener un color hexadecimal válido (ej. #3b82f6).');
    });

    it('debe validar la unicidad del nombre entre grupos existentes', () => {
      const existing: Group[] = [
        { id: 'g1', name: 'Halcones', color: '#3b82f6', isActive: true, score: 0 },
      ];

      const duplicateGroup: Group = {
        id: 'g2',
        name: 'halcones', // Mismo nombre en minúscula
        color: '#ef4444',
        isActive: true,
        score: 0,
      };

      const result = validateGroup(duplicateGroup, existing);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.includes('Ya existe otro grupo'))).toBe(true);
    });
  });

  describe('Validación de Colección Completa', () => {
    it('debe validar exitosamente un set completo de 8 grupos válidos', () => {
      const validSet: Group[] = Array.from({ length: 8 }, (_, i) => ({
        id: `g-${i + 1}`,
        name: `Grupo Juvenil ${i + 1}`,
        color: '#3b82f6',
        isActive: true,
        score: 0,
      }));

      const result = validateGroupCollection(validSet);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });
});
