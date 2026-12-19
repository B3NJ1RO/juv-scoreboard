import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_CEREMONY_STORAGE_KEY,
  DEMO_CEREMONY_UPDATED_EVENT,
  getLatestDemoCeremony,
  readDemoCeremonyStore,
  subscribeDemoCeremonyStorage,
  writeDemoCeremonyStore,
} from '@/utils/demoCeremonyStorage';
import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
} from '@/types/database';

function installFakeWindow() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<(event: Event) => void>>();

  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    dispatchEvent: (event: Event) => {
      listeners.get(event.type)?.forEach((listener) => listener(event));
      return true;
    },
    addEventListener: (type: string, listener: (event: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: (event: Event) => void) => {
      listeners.get(type)?.delete(listener);
    },
  };

  vi.stubGlobal('window', fakeWindow);
  return { store, fakeWindow };
}

const publication = (
  id: string,
  publicationNumber: number
): CompetitionResultPublicationRow => ({
  id,
  competition_id: 'demo-competition',
  publication_number: publicationNumber,
  results_count: 1,
  published_by: 'demo-operator',
  published_at: `2026-12-19T21:0${publicationNumber}:00Z`,
  created_at: `2026-12-19T21:0${publicationNumber}:00Z`,
});

const result = (
  id: string,
  publicationId: string,
  rank: number
): CompetitionResultRow => ({
  id,
  publication_id: publicationId,
  competition_id: 'demo-competition',
  group_id: `group-${rank}`,
  group_name: `Grupo ${rank}`,
  group_color: '#f97316',
  final_score: 100 - rank,
  rank,
  is_tied: false,
  tied_with_group_ids: [],
  published_at:
    publicationId === 'pub-1'
      ? '2026-12-19T21:01:00Z'
      : '2026-12-19T21:02:00Z',
  created_at:
    publicationId === 'pub-1'
      ? '2026-12-19T21:01:00Z'
      : '2026-12-19T21:02:00Z',
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Ceremonia en modo demo - persistencia local', () => {
  it('guarda y recupera publicaciones e instantáneas separadas por versión', () => {
    const { store } = installFakeWindow();

    writeDemoCeremonyStore({
      publications: [publication('pub-1', 1), publication('pub-2', 2)],
      results: [
        result('res-1', 'pub-1', 1),
        result('res-2', 'pub-2', 1),
      ],
    });

    expect(store.has(DEMO_CEREMONY_STORAGE_KEY)).toBe(true);
    const read = readDemoCeremonyStore();
    expect(read.publications.map((item) => item.id)).toEqual([
      'pub-2',
      'pub-1',
    ]);

    const latest = getLatestDemoCeremony(read);
    expect(latest.publication?.id).toBe('pub-2');
    expect(latest.results.map((item) => item.id)).toEqual(['res-2']);
  });

  it('notifica cambios locales y entre pestañas a la ceremonia abierta', () => {
    const { fakeWindow, store } = installFakeWindow();
    const listener = vi.fn();
    const unsubscribe = subscribeDemoCeremonyStorage(listener);

    writeDemoCeremonyStore({
      publications: [publication('pub-1', 1)],
      results: [result('res-1', 'pub-1', 1)],
    });
    expect(listener).toHaveBeenCalledTimes(1);

    const storageEvent = new Event('storage');
    Object.defineProperty(storageEvent, 'key', {
      value: DEMO_CEREMONY_STORAGE_KEY,
    });
    fakeWindow.dispatchEvent(storageEvent);
    expect(listener).toHaveBeenCalledTimes(2);

    store.clear();
    writeDemoCeremonyStore({ publications: [], results: [] });
    expect(listener).toHaveBeenCalledTimes(3);
    expect(readDemoCeremonyStore().publications).toEqual([]);
    expect(DEMO_CEREMONY_UPDATED_EVENT).toContain('demo-ceremony');
    unsubscribe();
  });
});
