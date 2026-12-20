import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_CACHE_STORAGE_KEY,
  clearCachedAuthSession,
  readCachedAuthSession,
  writeCachedAuthSession,
} from '@/utils/authCache';
import type { AuthUser, ProfileRow } from '@/types';

function makeProfile(): ProfileRow {
  return {
    id: 'admin-1',
    email: 'admin@example.test',
    full_name: 'Admin offline',
    role: 'Admin',
    is_active: true,
    created_at: '2026-12-01T18:00:00Z',
    updated_at: '2026-12-20T18:00:00Z',
  };
}

function makeUser(profile: ProfileRow): AuthUser {
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name ?? '',
    role: profile.role,
    isActive: profile.is_active,
  };
}

describe('Caché de autenticación para recarga offline', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('guarda y recupera usuario + perfil con marca de tiempo', () => {
    const profile = makeProfile();
    const user = makeUser(profile);
    writeCachedAuthSession(user, profile);

    const cached = readCachedAuthSession();
    expect(cached?.user).toEqual(user);
    expect(cached?.profile).toEqual(profile);
    expect(cached?.cachedAt).toEqual(expect.any(String));
  });

  it('no depende de la red y se limpia al cerrar sesión', () => {
    writeCachedAuthSession(makeUser(makeProfile()), makeProfile());
    expect(readCachedAuthSession()?.user.id).toBe('admin-1');

    clearCachedAuthSession();
    expect(readCachedAuthSession()).toBeNull();
  });

  it('ignora JSON corrupto y sesiones sin usuario', () => {
    window.localStorage.setItem(AUTH_CACHE_STORAGE_KEY, '{no-json');
    expect(readCachedAuthSession()).toBeNull();

    window.localStorage.setItem(
      AUTH_CACHE_STORAGE_KEY,
      JSON.stringify({ profile: null, cachedAt: '2026-12-20T00:00:00Z' })
    );
    expect(readCachedAuthSession()).toBeNull();
  });
});
