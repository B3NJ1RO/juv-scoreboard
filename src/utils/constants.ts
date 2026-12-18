import type { QuickPointValue, UserRole } from '@/types';

export const USER_ROLES: readonly UserRole[] = [
  'Superadmin',
  'Admin',
  'Helper',
  'Observer',
] as const;

export const QUICK_POINTS: readonly QuickPointValue[] = [10, 50, 100] as const;

export const GROUP_CONSTRAINTS = {
  MIN_GROUPS: 6,
  MAX_GROUPS: 10,
} as const;

export const DEFAULT_GROUP_COLORS = [
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Amber/Yellow
  '#22c55e', // Green
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#14b8a6', // Teal
  '#f43f5e', // Rose
] as const;
