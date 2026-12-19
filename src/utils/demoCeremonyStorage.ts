import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
} from '@/types/database';

export const DEMO_CEREMONY_STORAGE_KEY =
  'juv-scoreboard:demo-ceremony-publications-v1';
export const DEMO_CEREMONY_UPDATED_EVENT =
  'juv-scoreboard:demo-ceremony-updated';

export interface DemoCeremonyStore {
  publications: CompetitionResultPublicationRow[];
  results: CompetitionResultRow[];
}

const EMPTY_STORE: DemoCeremonyStore = {
  publications: [],
  results: [],
};

function sortPublications(
  publications: CompetitionResultPublicationRow[]
): CompetitionResultPublicationRow[] {
  return [...publications].sort(
    (a, b) => b.publication_number - a.publication_number
  );
}

export function readDemoCeremonyStore(): DemoCeremonyStore {
  if (typeof window === 'undefined') return EMPTY_STORE;

  try {
    const raw = window.localStorage.getItem(DEMO_CEREMONY_STORAGE_KEY);
    if (!raw) return EMPTY_STORE;
    const parsed = JSON.parse(raw) as Partial<DemoCeremonyStore>;
    const publications = Array.isArray(parsed.publications)
      ? sortPublications(parsed.publications)
      : [];
    const results = Array.isArray(parsed.results) ? parsed.results : [];
    return { publications, results };
  } catch {
    return EMPTY_STORE;
  }
}

export function writeDemoCeremonyStore(store: DemoCeremonyStore): void {
  if (typeof window === 'undefined') return;

  const normalized: DemoCeremonyStore = {
    publications: sortPublications(store.publications),
    results: store.results,
  };
  window.localStorage.setItem(
    DEMO_CEREMONY_STORAGE_KEY,
    JSON.stringify(normalized)
  );
  window.dispatchEvent(new Event(DEMO_CEREMONY_UPDATED_EVENT));
}

export function subscribeDemoCeremonyStorage(
  listener: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === DEMO_CEREMONY_STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener('storage', handleStorage);
  window.addEventListener(DEMO_CEREMONY_UPDATED_EVENT, listener);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DEMO_CEREMONY_UPDATED_EVENT, listener);
  };
}

export function getLatestDemoCeremony(store: DemoCeremonyStore): {
  publication: CompetitionResultPublicationRow | null;
  results: CompetitionResultRow[];
} {
  const publication = store.publications[0] ?? null;
  if (!publication) {
    return { publication: null, results: [] };
  }
  return {
    publication,
    results: store.results.filter(
      (result) => result.publication_id === publication.id
    ),
  };
}
