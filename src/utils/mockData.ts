import type { Group, ScoreEntry } from '@/types';

export const MOCK_GROUPS: Group[] = [
  {
    id: 'grp-1',
    name: 'Fénix Radiante',
    color: '#f97316', // Orange
    order: 1,
    score: 850,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T20:15:00Z',
  },
  {
    id: 'grp-2',
    name: 'Titanes Azules',
    color: '#3b82f6', // Blue
    order: 2,
    score: 720,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T20:10:00Z',
  },
  {
    id: 'grp-3',
    name: 'Leones Dorados',
    color: '#eab308', // Amber/Gold
    order: 3,
    score: 720, // Empate con Titanes Azules para visualizar puestos compartidos
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T20:12:00Z',
  },
  {
    id: 'grp-4',
    name: 'Espartanos Verdes',
    color: '#22c55e', // Emerald
    order: 4,
    score: 640,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T19:55:00Z',
  },
  {
    id: 'grp-5',
    name: 'Gladiadores Rubí',
    color: '#ef4444', // Red
    order: 5,
    score: 590,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T19:40:00Z',
  },
  {
    id: 'grp-6',
    name: 'Centellas Violeta',
    color: '#8b5cf6', // Violet
    order: 6,
    score: 510,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T19:30:00Z',
  },
  {
    id: 'grp-7',
    name: 'Halcones Plateados',
    color: '#06b6d4', // Cyan
    order: 7,
    score: 480,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T19:20:00Z',
  },
  {
    id: 'grp-8',
    name: 'Vikingos Ámbar',
    color: '#ec4899', // Pink
    order: 8,
    score: 430,
    createdAt: '2026-12-17T18:00:00Z',
    updatedAt: '2026-12-17T19:10:00Z',
  },
];

export const MOCK_HISTORY: ScoreEntry[] = [
  {
    id: 'mov-1',
    groupId: 'grp-1',
    delta: 50,
    reason: 'Victoria en dinámica de relevos',
    timestamp: '2026-12-17T20:15:00Z',
    appliedBy: 'Superadmin (Joel)',
    undone: false,
  },
  {
    id: 'mov-2',
    groupId: 'grp-3',
    delta: 100,
    reason: 'Excelente presentación de porra',
    timestamp: '2026-12-17T20:12:00Z',
    appliedBy: 'Helper (Mateo)',
    undone: false,
  },
  {
    id: 'mov-3',
    groupId: 'grp-2',
    delta: -10,
    reason: 'Llegada tarde de integrantes al punto de encuentro',
    timestamp: '2026-12-17T20:10:00Z',
    appliedBy: 'Admin (Sofía)',
    undone: false,
  },
  {
    id: 'mov-4',
    groupId: 'grp-4',
    delta: 50,
    reason: 'Resolución de acertijo en tiempo récord',
    timestamp: '2026-12-17T19:55:00Z',
    appliedBy: 'Helper (Mateo)',
    undone: false,
  },
  {
    id: 'mov-5',
    groupId: 'grp-5',
    delta: 10,
    reason: 'Participación destacada en trivia bíblica',
    timestamp: '2026-12-17T19:40:00Z',
    appliedBy: 'Superadmin (Joel)',
    undone: false,
  },
  {
    id: 'mov-6',
    groupId: 'grp-6',
    delta: 50,
    reason: 'Limpieza y orden de su mesa',
    timestamp: '2026-12-17T19:30:00Z',
    appliedBy: 'Admin (Sofía)',
    undone: false,
  },
];
