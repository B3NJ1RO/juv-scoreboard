import type { ProfileRow } from '@/types/database';

export function formatPoints(points: number): string {
  if (points > 0) {
    return `+${points}`;
  }
  return `${points}`;
}

export function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return isoString;
  }
}

export function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString([], {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function resolveOperatorName(
  userId: string | null,
  profiles: ProfileRow[]
): string {
  if (!userId) return 'Sistema';
  const profile = profiles.find((item) => item.id === userId);
  if (!profile) return 'Operador';
  return profile.full_name?.trim() || profile.email || 'Operador';
}
