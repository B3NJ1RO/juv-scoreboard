export type TuttiFruttiRoundStatus =
  | 'letter'
  | 'reveal'
  | 'playing'
  | 'review'
  | 'results'
  | 'closed';

export type TuttiFruttiMatchStatus = 'active' | 'finished';

export type TuttiFruttiScore = 0 | 50 | 100;

export const SPANISH_ALPHABET = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'Ñ',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export type SpanishLetter = (typeof SPANISH_ALPHABET)[number];

export const TUTTI_FRUTTI_SECTIONS_PER_ROUND = 7;
export const TUTTI_FRUTTI_ROUND_DURATION_SECONDS = 120;
export const TUTTI_FRUTTI_COUNTDOWN_SECONDS = 3;

export interface TuttiFruttiSectionRow {
  id: string;
  competition_id: string;
  name: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface TuttiFruttiGroupTokenRow {
  id: string;
  competition_id: string;
  group_id: string;
  token: string;
  claimed_device_id: string | null;
  claimed_at: string | null;
  created_at: string;
}

export interface TuttiFruttiMatchRow {
  id: string;
  competition_id: string;
  name: string;
  status: TuttiFruttiMatchStatus;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface TuttiFruttiMatchGroupRow {
  id: string;
  match_id: string;
  group_id: string;
  group_name: string;
  group_color: string;
  group_order: number;
}

export interface TuttiFruttiRoundRow {
  id: string;
  match_id: string;
  round_number: number;
  letter: string;
  status: TuttiFruttiRoundStatus;
  duration_seconds: number;
  started_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  finish_count: number;
  review_group_id: string | null;
  created_at: string;
}

export interface TuttiFruttiRoundSectionRow {
  id: string;
  round_id: string;
  section_id: string | null;
  section_name: string;
  display_order: number;
}

export interface TuttiFruttiSubmissionRow {
  id: string;
  round_id: string;
  group_id: string;
  device_id: string;
  finish_order: number;
  submitted_at: string;
}

export interface TuttiFruttiAnswerRow {
  id: string;
  submission_id: string;
  round_section_id: string;
  answer_text: string;
  score: TuttiFruttiScore;
  scored_by: string | null;
  scored_at: string | null;
}

/** Grupo congelado dentro de una partida (shape JSON de las RPC). */
export interface TuttiFruttiMatchGroupInfo {
  groupId: string;
  groupName: string;
  groupColor: string;
  groupOrder: number;
}

/** Sección elegida para una ronda (shape JSON de las RPC). */
export interface TuttiFruttiRoundSectionInfo {
  id: string;
  sectionId: string | null;
  name: string;
  displayOrder: number;
}

export interface TuttiFruttiTokenInfo {
  id: string;
  groupId: string;
  groupName: string;
  groupColor: string;
  token: string;
  claimedDeviceId: string | null;
  claimedAt: string | null;
}

export interface TuttiFruttiAnswerInfo {
  id: string;
  answerText: string;
  score: TuttiFruttiScore;
  scoredAt: string | null;
}

export interface TuttiFruttiSubmissionInfo {
  id: string;
  roundId: string;
  groupId: string;
  finishOrder: number;
  submittedAt: string;
  answers: Record<string, TuttiFruttiAnswerInfo>;
}

export interface TuttiFruttiRoundScoreInfo {
  roundId: string;
  roundNumber: number;
  letter: string;
  groupId: string;
  roundScore: number;
}

export interface TuttiFruttiAdminState {
  competitionId: string;
  match: TuttiFruttiMatchRow | null;
  round: TuttiFruttiRoundRow | null;
  sections: TuttiFruttiSectionRow[];
  roundSections: TuttiFruttiRoundSectionInfo[];
  groups: TuttiFruttiMatchGroupInfo[];
  tokens: TuttiFruttiTokenInfo[];
  submissions: TuttiFruttiSubmissionInfo[];
  roundScores: TuttiFruttiRoundScoreInfo[];
  serverNow: string;
}

export interface TuttiFruttiDisplaySubmission {
  groupId: string;
  groupName: string;
  groupColor: string;
  finishOrder: number;
  submittedAt: string;
  answers: Record<
    string,
    { answerText: string; score: TuttiFruttiScore }
  >;
}

export interface TuttiFruttiDisplayState {
  competitionId: string;
  match: TuttiFruttiMatchRow | null;
  round: TuttiFruttiRoundRow | null;
  sections: TuttiFruttiRoundSectionInfo[];
  groups: TuttiFruttiMatchGroupInfo[];
  submissions: TuttiFruttiDisplaySubmission[];
  roundScores: TuttiFruttiRoundScoreInfo[];
  serverNow: string;
}

export interface TuttiFruttiPlayerAnswerInfo {
  answerText: string;
  score: TuttiFruttiScore;
}

export interface TuttiFruttiPlayerState {
  isValid: boolean;
  error?: string;
  token?: string;
  deviceId?: string;
  isClaimedByThisDevice?: boolean;
  group?: {
    id: string;
    name: string;
    color: string;
  } | null;
  match?: {
    id: string;
    name: string;
    status: TuttiFruttiMatchStatus;
  } | null;
  round?: {
    id: string;
    roundNumber: number;
    letter: string;
    status: TuttiFruttiRoundStatus;
    endsAt: string | null;
    startsAt: string | null;
    durationSeconds: number;
    finishCount: number;
    multiplier: number;
  } | null;
  sections?: Array<{
    id: string;
    name: string;
    displayOrder: number;
  }>;
  mySubmission?: {
    id: string;
    finishOrder: number;
    submittedAt: string;
    answers: Record<string, TuttiFruttiPlayerAnswerInfo>;
    totalScore: number;
  } | null;
  serverNow?: string;
}

export interface TuttiFruttiActionResult<T = Record<string, unknown>> {
  success: boolean;
  error?: string;
  data?: T;
}
