export type TuttiFruttiRoundStatus =
  | 'letter'
  | 'playing'
  | 'review'
  | 'results'
  | 'closed';

export type TuttiFruttiMatchStatus = 'active' | 'finished';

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
  ends_at: string | null;
  finish_count: number;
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
  score: 0 | 50 | 100;
  scored_by: string | null;
  scored_at: string | null;
}

export interface TuttiFruttiSubmissionWithAnswers {
  submission: TuttiFruttiSubmissionRow;
  groupId: string;
  groupName: string;
  groupColor: string;
  finishOrder: number;
  submittedAt: string;
  answers: Record<string, TuttiFruttiAnswerRow>; // round_section_id -> Answer
  totalRoundScore: number;
}

export interface TuttiFruttiDisplayState {
  competitionId: string;
  match: TuttiFruttiMatchRow | null;
  round: TuttiFruttiRoundRow | null;
  sections: TuttiFruttiRoundSectionRow[];
  groups: TuttiFruttiMatchGroupRow[];
  submissions: Array<{
    groupId: string;
    groupName: string;
    groupColor: string;
    finishOrder: number;
    submittedAt: string;
  }>;
  scoresByGroup: Record<string, { roundScore: number; matchScore: number }>;
  serverNow: string;
  multiplier: number; // 2^finish_count
}

export interface TuttiFruttiPlayerState {
  isValid: boolean;
  error?: string;
  token: string;
  deviceId: string;
  isClaimedByThisDevice: boolean;
  group: {
    id: string;
    name: string;
    color: string;
  } | null;
  match: {
    id: string;
    status: TuttiFruttiMatchStatus;
  } | null;
  round: {
    id: string;
    roundNumber: number;
    letter: string;
    status: TuttiFruttiRoundStatus;
    endsAt: string | null;
    finishCount: number;
    multiplier: number;
  } | null;
  sections: Array<{
    id: string;
    name: string;
    displayOrder: number;
  }>;
  mySubmission: {
    id: string;
    finishOrder: number;
    submittedAt: string;
    answers: Record<string, { text: string; score: number }>;
    totalScore: number;
  } | null;
  serverNow: string;
}
