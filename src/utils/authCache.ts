import type { AuthUser, ProfileRow } from '@/types';

export const AUTH_CACHE_STORAGE_KEY = 'juv-scoreboard:auth-cache-v1';

export interface CachedAuthSession {
  user: AuthUser;
  profile: ProfileRow | null;
  cachedAt: string;
}

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && Boolean(window.localStorage);
}

export function readCachedAuthSession(): CachedAuthSession | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(AUTH_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthSession>;
    if (!parsed.user || typeof parsed.user.id !== 'string') return null;
    return {
      user: parsed.user,
      profile: parsed.profile ?? null,
      cachedAt: parsed.cachedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeCachedAuthSession(
  user: AuthUser,
  profile: ProfileRow | null
): void {
  if (!canUseStorage()) return;
  try {
    const payload: CachedAuthSession = {
      user,
      profile,
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(
      AUTH_CACHE_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // Sin cuota o navegación privada: el modo offline simplemente no persiste sesión.
  }
}

export function clearCachedAuthSession(): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(AUTH_CACHE_STORAGE_KEY);
  } catch {
    // Ignorado
  }
}
