import type {
  CompetitionRow,
  CompetitionScoreResetRow,
  DisplayTimerAction,
  DisplayTimerStatus,
  GroupRow,
  ProfileRow,
  ScoreMovementRow,
} from '@/types/database';
import { MOCK_GROUPS, MOCK_HISTORY } from './mockData';

export const DEMO_SCOREBOARD_STORAGE_KEY =
  'juv-scoreboard:demo-scoreboard-v2';
export const DEMO_SCOREBOARD_UPDATED_EVENT =
  'juv-scoreboard:demo-scoreboard-updated';

export const DEMO_DISPLAY_STATE_STORAGE_KEY =
  'juv-scoreboard:demo-display-state-v1';
export const DEMO_DISPLAY_STATE_UPDATED_EVENT =
  'juv-scoreboard:demo-display-state-updated';

export const DEMO_COMPETITION_ID = 'demo-competition';

export interface DemoScoreboardStore {
  competition: CompetitionRow;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  resets: CompetitionScoreResetRow[];
  profiles: ProfileRow[];
}

export interface DemoDisplayState {
  competition_id: string;
  scene: 'scoreboard' | 'ceremony' | 'tutti_frutti';
  ceremony_publication_id: string | null;
  timer_status: DisplayTimerStatus;
  timer_duration_seconds: number;
  timer_remaining_seconds: number;
  timer_ends_at: string | null;
  timer_show_minutes: boolean;
  timer_sequence: number;
  timer_last_action: DisplayTimerAction | null;
  updated_at: string;
}

const DEMO_TIMESTAMP = '2026-12-17T18:00:00Z';

export const DEFAULT_DEMO_COMPETITION: CompetitionRow = {
  id: DEMO_COMPETITION_ID,
  name: 'Cena de Gala Juvenil (Demo)',
  description: 'Datos locales de demostración',
  status: 'active',
  min_groups: 6,
  max_groups: 10,
  score_epoch: 0,
  created_by: null,
  created_at: DEMO_TIMESTAMP,
  updated_at: '2026-12-17T20:15:00Z',
};

export const DEFAULT_DEMO_PROFILES: ProfileRow[] = [
  {
    id: 'demo-profile-joel',
    email: 'joel@demo.local',
    full_name: 'Superadmin (Joel)',
    role: 'Superadmin',
    is_active: true,
    created_at: DEMO_TIMESTAMP,
    updated_at: DEMO_TIMESTAMP,
  },
  {
    id: 'demo-profile-sofia',
    email: 'sofia@demo.local',
    full_name: 'Admin (Sofía)',
    role: 'Admin',
    is_active: true,
    created_at: DEMO_TIMESTAMP,
    updated_at: DEMO_TIMESTAMP,
  },
  {
    id: 'demo-profile-mateo',
    email: 'mateo@demo.local',
    full_name: 'Helper (Mateo)',
    role: 'Helper',
    is_active: true,
    created_at: DEMO_TIMESTAMP,
    updated_at: DEMO_TIMESTAMP,
  },
];

const DEMO_PROFILE_BY_NAME = new Map(
  DEFAULT_DEMO_PROFILES.map((profile) => [profile.full_name ?? '', profile.id])
);

const DEMO_GROUP_NUMBER = new Map(
  MOCK_GROUPS.map((group, index) => [group.id, index + 1])
);

export const DEFAULT_DEMO_GROUPS: GroupRow[] = MOCK_GROUPS.map(
  (group, index) => ({
    id: `group-${index + 1}`,
    competition_id: DEMO_COMPETITION_ID,
    name: group.name,
    color: group.color,
    is_active: group.isActive,
    display_order: group.order ?? index + 1,
    score: group.score,
    created_at: group.createdAt ?? DEMO_TIMESTAMP,
    updated_at: group.updatedAt ?? DEMO_TIMESTAMP,
  })
);

export const DEFAULT_DEMO_MOVEMENTS: ScoreMovementRow[] = MOCK_HISTORY.map(
  (movement, index) => ({
    id: movement.id,
    competition_id: DEMO_COMPETITION_ID,
    group_id: `group-${DEMO_GROUP_NUMBER.get(movement.groupId) ?? index + 1}`,
    points: movement.points,
    operation_type: movement.operationType,
    reason: movement.reason ?? null,
    created_by:
      DEMO_PROFILE_BY_NAME.get(movement.responsibleUser) ??
      DEFAULT_DEMO_PROFILES[0]!.id,
    undone: movement.undone,
    undone_at: movement.undoneAt ?? null,
    undone_by: movement.undoneBy ?? null,
    related_movement_id: movement.relatedMovementId ?? null,
    score_epoch: 0,
    created_at: movement.timestamp,
  })
);

export const DEFAULT_DEMO_DISPLAY_STATE: DemoDisplayState = {
  competition_id: DEMO_COMPETITION_ID,
  scene: 'scoreboard',
  ceremony_publication_id: null,
  timer_status: 'stopped',
  timer_duration_seconds: 0,
  timer_remaining_seconds: 0,
  timer_ends_at: null,
  timer_show_minutes: false,
  timer_sequence: 0,
  timer_last_action: null,
  updated_at: DEMO_TIMESTAMP,
};

export function createDefaultDemoScoreboardStore(): DemoScoreboardStore {
  return {
    competition: { ...DEFAULT_DEMO_COMPETITION },
    groups: DEFAULT_DEMO_GROUPS.map((group) => ({ ...group })),
    movements: DEFAULT_DEMO_MOVEMENTS.map((movement) => ({ ...movement })),
    resets: [],
    profiles: DEFAULT_DEMO_PROFILES.map((profile) => ({ ...profile })),
  };
}

function canUseWindow(): boolean {
  return typeof window !== 'undefined' && Boolean(window.localStorage);
}

export function readDemoScoreboardStore(): DemoScoreboardStore {
  if (!canUseWindow()) return createDefaultDemoScoreboardStore();

  try {
    const raw = window.localStorage.getItem(DEMO_SCOREBOARD_STORAGE_KEY);
    if (!raw) return createDefaultDemoScoreboardStore();
    const parsed = JSON.parse(raw) as Partial<DemoScoreboardStore>;
    if (!parsed.competition || !Array.isArray(parsed.groups)) {
      return createDefaultDemoScoreboardStore();
    }
    return {
      competition: {
        ...DEFAULT_DEMO_COMPETITION,
        ...parsed.competition,
        score_epoch: parsed.competition.score_epoch ?? 0,
      },
      groups: parsed.groups,
      movements: Array.isArray(parsed.movements)
        ? parsed.movements
        : createDefaultDemoScoreboardStore().movements,
      resets: Array.isArray(parsed.resets) ? parsed.resets : [],
      profiles:
        Array.isArray(parsed.profiles) && parsed.profiles.length > 0
          ? parsed.profiles
          : DEFAULT_DEMO_PROFILES.map((profile) => ({ ...profile })),
    };
  } catch {
    return createDefaultDemoScoreboardStore();
  }
}

export function writeDemoScoreboardStore(store: DemoScoreboardStore): void {
  if (!canUseWindow()) return;
  window.localStorage.setItem(
    DEMO_SCOREBOARD_STORAGE_KEY,
    JSON.stringify(store)
  );
  window.dispatchEvent(new Event(DEMO_SCOREBOARD_UPDATED_EVENT));
}

export function subscribeDemoScoreboardStorage(
  listener: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === DEMO_SCOREBOARD_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(DEMO_SCOREBOARD_UPDATED_EVENT, listener);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DEMO_SCOREBOARD_UPDATED_EVENT, listener);
  };
}

export function readDemoDisplayState(): DemoDisplayState {
  if (!canUseWindow()) return { ...DEFAULT_DEMO_DISPLAY_STATE };
  try {
    const raw = window.localStorage.getItem(DEMO_DISPLAY_STATE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEMO_DISPLAY_STATE };
    const parsed = JSON.parse(raw) as Partial<DemoDisplayState>;
    return {
      ...DEFAULT_DEMO_DISPLAY_STATE,
      ...parsed,
      competition_id: parsed.competition_id ?? DEMO_COMPETITION_ID,
    };
  } catch {
    return { ...DEFAULT_DEMO_DISPLAY_STATE };
  }
}

export function writeDemoDisplayState(state: DemoDisplayState): void {
  if (!canUseWindow()) return;
  const normalized: DemoDisplayState = {
    ...state,
    updated_at: new Date().toISOString(),
  };
  window.localStorage.setItem(
    DEMO_DISPLAY_STATE_STORAGE_KEY,
    JSON.stringify(normalized)
  );
  window.dispatchEvent(new Event(DEMO_DISPLAY_STATE_UPDATED_EVENT));
}

export function subscribeDemoDisplayState(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === DEMO_DISPLAY_STATE_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(DEMO_DISPLAY_STATE_UPDATED_EVENT, listener);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DEMO_DISPLAY_STATE_UPDATED_EVENT, listener);
  };
}

export const DEMO_TUTTI_FRUTTI_STORAGE_KEY = 'juv-scoreboard:demo-tutti-frutti-v2';
export const DEMO_TUTTI_FRUTTI_UPDATED_EVENT = 'juv-scoreboard:demo-tutti-frutti-updated';

export interface DemoTuttiFruttiMatchGroup {
  id: string;
  match_id: string;
  group_id: string;
  group_name: string;
  group_color: string;
  group_order: number;
}

export interface DemoTuttiFruttiStore {
  sections: Array<{
    id: string;
    competition_id: string;
    name: string;
    display_order: number;
    is_active: boolean;
    created_at: string;
  }>;
  tokens: Array<{
    id: string;
    competition_id: string;
    group_id: string;
    token: string;
    claimed_device_id: string | null;
    claimed_at: string | null;
    created_at: string;
  }>;
  matches: Array<{
    id: string;
    competition_id: string;
    name: string;
    status: 'active' | 'finished';
    created_by: string | null;
    created_at: string;
    finished_at: string | null;
  }>;
  matchGroups: DemoTuttiFruttiMatchGroup[];
  rounds: Array<{
    id: string;
    match_id: string;
    round_number: number;
    letter: string;
    status: 'letter' | 'reveal' | 'playing' | 'review' | 'results' | 'closed';
    duration_seconds: number;
    started_at: string | null;
    starts_at: string | null;
    ends_at: string | null;
    finish_count: number;
    review_group_id: string | null;
    created_at: string;
  }>;
  roundSections: Array<{
    id: string;
    round_id: string;
    section_id: string | null;
    section_name: string;
    display_order: number;
  }>;
  submissions: Array<{
    id: string;
    round_id: string;
    group_id: string;
    device_id: string;
    finish_order: number;
    submitted_at: string;
  }>;
  answers: Array<{
    id: string;
    submission_id: string;
    round_section_id: string;
    answer_text: string;
    score: 0 | 50 | 100;
    scored_by: string | null;
    scored_at: string | null;
  }>;
}

export function getDefaultDemoTuttiFruttiStore(): DemoTuttiFruttiStore {
  const sections = [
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
  ].map((name, index) => ({
    id: `demo-sec-${index + 1}`,
    competition_id: DEMO_COMPETITION_ID,
    name,
    display_order: index,
    is_active: true,
    created_at: DEMO_TIMESTAMP,
  }));

  const tokens = DEFAULT_DEMO_GROUPS.map((g, index) => ({
    id: `demo-token-${index + 1}`,
    competition_id: DEMO_COMPETITION_ID,
    group_id: g.id,
    token: `demo-tutti-token-group-${index + 1}-fixed-secret-0001`,
    claimed_device_id: null,
    claimed_at: null,
    created_at: DEMO_TIMESTAMP,
  }));

  return {
    sections,
    tokens,
    matches: [],
    matchGroups: [],
    rounds: [],
    roundSections: [],
    submissions: [],
    answers: [],
  };
}

export function readDemoTuttiFruttiStore(): DemoTuttiFruttiStore {
  if (!canUseWindow()) return getDefaultDemoTuttiFruttiStore();
  try {
    const raw = window.localStorage.getItem(DEMO_TUTTI_FRUTTI_STORAGE_KEY);
    if (!raw) {
      const initial = getDefaultDemoTuttiFruttiStore();
      writeDemoTuttiFruttiStore(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<DemoTuttiFruttiStore>;
    const defaultStore = getDefaultDemoTuttiFruttiStore();
    return {
      sections: parsed.sections ?? defaultStore.sections,
      tokens: parsed.tokens ?? defaultStore.tokens,
      matches: parsed.matches ?? defaultStore.matches,
      matchGroups: parsed.matchGroups ?? defaultStore.matchGroups,
      rounds: (parsed.rounds ?? defaultStore.rounds).map((round) => ({
        ...round,
        starts_at: round.starts_at ?? null,
        review_group_id: round.review_group_id ?? null,
      })),
      roundSections: parsed.roundSections ?? defaultStore.roundSections,
      submissions: parsed.submissions ?? defaultStore.submissions,
      answers: parsed.answers ?? defaultStore.answers,
    };
  } catch {
    return getDefaultDemoTuttiFruttiStore();
  }
}

export function writeDemoTuttiFruttiStore(store: DemoTuttiFruttiStore): void {
  if (!canUseWindow()) return;
  window.localStorage.setItem(DEMO_TUTTI_FRUTTI_STORAGE_KEY, JSON.stringify(store));
  window.dispatchEvent(new Event(DEMO_TUTTI_FRUTTI_UPDATED_EVENT));
}

export function subscribeDemoTuttiFrutti(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === DEMO_TUTTI_FRUTTI_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(DEMO_TUTTI_FRUTTI_UPDATED_EVENT, listener);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(DEMO_TUTTI_FRUTTI_UPDATED_EVENT, listener);
  };
}
