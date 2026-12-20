import { getSupabaseClient, isSupabaseConfigured } from './client';
import type {
  TuttiFruttiActionResult,
  TuttiFruttiAdminState,
  TuttiFruttiAnswerInfo,
  TuttiFruttiDisplayState,
  TuttiFruttiMatchGroupInfo,
  TuttiFruttiMatchRow,
  TuttiFruttiPlayerState,
  TuttiFruttiRoundRow,
  TuttiFruttiRoundScoreInfo,
  TuttiFruttiRoundSectionInfo,
  TuttiFruttiSectionRow,
  TuttiFruttiSubmissionInfo,
  TuttiFruttiTokenInfo,
  TuttiFruttiScore,
  SpanishLetter,
} from '@/types/tuttiFrutti';
import {
  SPANISH_ALPHABET,
  TUTTI_FRUTTI_COUNTDOWN_SECONDS,
  TUTTI_FRUTTI_SECTIONS_PER_ROUND,
} from '@/types/tuttiFrutti';
import {
  DEMO_COMPETITION_ID,
  readDemoScoreboardStore,
  readDemoDisplayState,
  readDemoTuttiFruttiStore,
  writeDemoDisplayState,
  writeDemoTuttiFruttiStore,
  type DemoTuttiFruttiStore,
} from '@/utils/demoStateStorage';

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseAction<T = Record<string, unknown>>(
  data: unknown,
  error: { message: string } | null,
  fallback: string
): TuttiFruttiActionResult<T> {
  if (error) return { success: false, error: error.message || fallback };
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const record = data as Record<string, unknown>;
    if (record.success === false) {
      return {
        success: false,
        error:
          typeof record.error === 'string' && record.error.length > 0
            ? record.error
            : fallback,
      };
    }
    return { success: true, data: record as T };
  }
  return { success: true };
}

function normalizeAnswerText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 200);
}

function shufflePick<T>(items: readonly T[], count: number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = pool[i];
    const b = pool[j];
    if (a !== undefined && b !== undefined) {
      pool[i] = b;
      pool[j] = a;
    }
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export interface TuttiFruttiSubmitResult {
  success: boolean;
  error?: string;
  finishOrder?: number;
  endsAt?: string;
  multiplier?: number;
}

export interface TuttiFruttiClaimResult {
  success: boolean;
  error?: string;
  group?: { id: string; name: string; color: string };
}

export interface AnswerPayload {
  roundSectionId: string;
  text: string;
}

// ---------------------------------------------------------------------------
// Demo (localStorage) helpers
// ---------------------------------------------------------------------------

function demoAllGroups() {
  return readDemoScoreboardStore().groups;
}

function demoActiveGroups() {
  return demoAllGroups()
    .filter((group) => group.is_active)
    .sort(
      (a, b) =>
        a.display_order - b.display_order || a.name.localeCompare(b.name)
    );
}

function demoMatchGroups(
  store: DemoTuttiFruttiStore,
  matchId: string
): TuttiFruttiMatchGroupInfo[] {
  return store.matchGroups
    .filter((row) => row.match_id === matchId)
    .sort((a, b) => a.group_order - b.group_order)
    .map((row) => ({
      groupId: row.group_id,
      groupName: row.group_name,
      groupColor: row.group_color,
      groupOrder: row.group_order,
    }));
}

function demoActiveMatch(
  store: DemoTuttiFruttiStore
): TuttiFruttiMatchRow | null {
  const matches = store.matches
    .filter((match) => match.competition_id === DEMO_COMPETITION_ID)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    });
  return (matches[0] as TuttiFruttiMatchRow | undefined) ?? null;
}

function demoComputeRoundScores(
  store: DemoTuttiFruttiStore,
  matchId: string
): TuttiFruttiRoundScoreInfo[] {
  const matchGroupRows = store.matchGroups
    .filter((row) => row.match_id === matchId)
    .sort((a, b) => a.group_order - b.group_order);
  const scoredRounds = store.rounds
    .filter(
      (item) =>
        item.match_id === matchId &&
        ['review', 'results', 'closed'].includes(item.status)
    )
    .sort((a, b) => a.round_number - b.round_number);
  const submissionById = new Map(
    store.submissions.map((submission) => [submission.id, submission])
  );
  const totals = new Map<string, number>();
  for (const answer of store.answers) {
    const submission = submissionById.get(answer.submission_id);
    if (!submission) continue;
    const key = `${submission.round_id}:${submission.group_id}`;
    totals.set(key, (totals.get(key) ?? 0) + answer.score);
  }

  const rows: TuttiFruttiRoundScoreInfo[] = [];
  for (const scoredRound of scoredRounds) {
    for (const groupRow of matchGroupRows) {
      rows.push({
        roundId: scoredRound.id,
        roundNumber: scoredRound.round_number,
        letter: scoredRound.letter,
        groupId: groupRow.group_id,
        roundScore: totals.get(`${scoredRound.id}:${groupRow.group_id}`) ?? 0,
      });
    }
  }
  return rows;
}

function demoBuildAdminState(): TuttiFruttiAdminState {
  const store = readDemoTuttiFruttiStore();
  const allGroups = demoAllGroups();
  const competitionId = DEMO_COMPETITION_ID;
  const match = demoActiveMatch(store);

  const matchRounds = match
    ? store.rounds
        .filter((round) => round.match_id === match.id)
        .sort((a, b) => b.round_number - a.round_number)
    : [];
  const round = (matchRounds[0] as TuttiFruttiRoundRow | undefined) ?? null;

  const sections = store.sections
    .filter((section) => section.competition_id === competitionId)
    .map<TuttiFruttiSectionRow>((section) => ({ ...section }))
    .sort(
      (a, b) =>
        a.display_order - b.display_order ||
        a.created_at.localeCompare(b.created_at)
    );

  const roundSections: TuttiFruttiRoundSectionInfo[] = round
    ? store.roundSections
        .filter((row) => row.round_id === round.id)
        .sort((a, b) => a.display_order - b.display_order)
        .map((row) => ({
          id: row.id,
          sectionId: row.section_id,
          name: row.section_name,
          displayOrder: row.display_order,
        }))
    : [];

  const groups: TuttiFruttiMatchGroupInfo[] = match
    ? demoMatchGroups(store, match.id)
    : demoActiveGroups().map((group) => ({
        groupId: group.id,
        groupName: group.name,
        groupColor: group.color,
        groupOrder: group.display_order,
      }));

  const tokens: TuttiFruttiTokenInfo[] = store.tokens
    .filter((token) => token.competition_id === competitionId)
    .map((token) => {
      const group = allGroups.find((item) => item.id === token.group_id);
      return {
        id: token.id,
        groupId: token.group_id,
        groupName: group?.name ?? 'Grupo',
        groupColor: group?.color ?? '#647475',
        token: token.token,
        claimedDeviceId: token.claimed_device_id,
        claimedAt: token.claimed_at,
      };
    });

  const submissions: TuttiFruttiSubmissionInfo[] = round
    ? store.submissions
        .filter((submission) => submission.round_id === round.id)
        .sort((a, b) => a.finish_order - b.finish_order)
        .map((submission) => {
          const answers: Record<string, TuttiFruttiAnswerInfo> = {};
          for (const answer of store.answers) {
            if (answer.submission_id !== submission.id) continue;
            answers[answer.round_section_id] = {
              id: answer.id,
              answerText: answer.answer_text,
              score: answer.score,
              scoredAt: answer.scored_at,
            };
          }
          return {
            id: submission.id,
            roundId: submission.round_id,
            groupId: submission.group_id,
            finishOrder: submission.finish_order,
            submittedAt: submission.submitted_at,
            answers,
          };
        })
    : [];

  const roundScores = match
    ? demoComputeRoundScores(store, match.id)
    : [];

  return {
    competitionId,
    match,
    round,
    sections,
    roundSections,
    groups,
    tokens,
    submissions,
    roundScores,
    serverNow: nowIso(),
  };
}

function demoBuildDisplayState(): TuttiFruttiDisplayState {
  const store = readDemoTuttiFruttiStore();
  const active = store.matches
    .filter(
      (match) =>
        match.competition_id === DEMO_COMPETITION_ID &&
        match.status === 'active'
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const match = (active as TuttiFruttiMatchRow | undefined) ?? null;

  if (!match) {
    return {
      competitionId: DEMO_COMPETITION_ID,
      match: null,
      round: null,
      sections: [],
      groups: [],
      submissions: [],
      roundScores: [],
      serverNow: nowIso(),
    };
  }

  const latestRound = store.rounds
    .filter((round) => round.match_id === match.id)
    .sort((a, b) => b.round_number - a.round_number)[0];
  const round = (latestRound as TuttiFruttiRoundRow | undefined) ?? null;
  const groups = demoMatchGroups(store, match.id);

  const sections: TuttiFruttiRoundSectionInfo[] = round
    ? store.roundSections
        .filter((row) => row.round_id === round.id)
        .sort((a, b) => a.display_order - b.display_order)
        .map((row) => ({
          id: row.id,
          sectionId: row.section_id,
          name: row.section_name,
          displayOrder: row.display_order,
        }))
    : [];

  const submissions = round
    ? store.submissions
        .filter((submission) => submission.round_id === round.id)
        .sort((a, b) => a.finish_order - b.finish_order)
        .map((submission) => {
          const group = groups.find(
            (item) => item.groupId === submission.group_id
          );
          const answers: Record<
            string,
            { answerText: string; score: TuttiFruttiScore }
          > = {};
          for (const answer of store.answers) {
            if (answer.submission_id !== submission.id) continue;
            answers[answer.round_section_id] = {
              answerText: answer.answer_text,
              score: answer.score,
            };
          }
          return {
            groupId: submission.group_id,
            groupName: group?.groupName ?? 'Grupo',
            groupColor: group?.groupColor ?? '#647475',
            finishOrder: submission.finish_order,
            submittedAt: submission.submitted_at,
            answers,
          };
        })
    : [];

  return {
    competitionId: DEMO_COMPETITION_ID,
    match,
    round,
    sections,
    groups,
    submissions,
    roundScores: demoComputeRoundScores(store, match.id),
    serverNow: nowIso(),
  };
}

function demoBuildPlayerState(
  token: string,
  deviceId: string
): TuttiFruttiPlayerState {
  const store = readDemoTuttiFruttiStore();
  const tokenRow = store.tokens.find((item) => item.token === token);
  if (!tokenRow) {
    return { isValid: false, error: 'Token inválido.' };
  }
  if (
    tokenRow.claimed_device_id !== null &&
    tokenRow.claimed_device_id !== deviceId
  ) {
    return {
      isValid: false,
      error: 'Este enlace ya está vinculado a otro dispositivo.',
    };
  }

  const group = demoAllGroups().find(
    (item) => item.id === tokenRow.group_id
  );
  const active = store.matches
    .filter(
      (match) =>
        match.competition_id === tokenRow.competition_id &&
        match.status === 'active'
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const match = (active as TuttiFruttiMatchRow | undefined) ?? null;

  const latestRound = match
    ? store.rounds
        .filter((round) => round.match_id === match.id)
        .sort((a, b) => b.round_number - a.round_number)[0]
    : undefined;
  const round = (latestRound as TuttiFruttiRoundRow | undefined) ?? null;

  const submission =
    round && store.submissions.find(
      (item) => item.round_id === round.id && item.group_id === tokenRow.group_id
    );
  const sections = round
    ? store.roundSections
        .filter((row) => row.round_id === round.id)
        .sort((a, b) => a.display_order - b.display_order)
        .map((row) => ({
          id: row.id,
          name: row.section_name,
          displayOrder: row.display_order,
        }))
    : [];

  let mySubmission: TuttiFruttiPlayerState['mySubmission'] = null;
  if (submission) {
    const answers: Record<
      string,
      { answerText: string; score: TuttiFruttiScore }
    > = {};
    let totalScore = 0;
    for (const answer of store.answers) {
      if (answer.submission_id !== submission.id) continue;
      answers[answer.round_section_id] = {
        answerText: answer.answer_text,
        score: answer.score,
      };
      totalScore += answer.score;
    }
    mySubmission = {
      id: submission.id,
      finishOrder: submission.finish_order,
      submittedAt: submission.submitted_at,
      answers,
      totalScore,
    };
  }

  return {
    isValid: true,
    token,
    deviceId,
    isClaimedByThisDevice: tokenRow.claimed_device_id === deviceId,
    group: group
      ? { id: group.id, name: group.name, color: group.color }
      : null,
    match: match
      ? { id: match.id, name: match.name, status: match.status }
      : null,
    round: round
      ? {
          id: round.id,
          roundNumber: round.round_number,
          letter: round.letter,
          status: round.status,
          endsAt: round.ends_at,
          startsAt: round.starts_at ?? null,
          durationSeconds: round.duration_seconds ?? 120,
          finishCount: round.finish_count,
          multiplier: Math.pow(2, round.finish_count),
        }
      : null,
    sections,
    mySubmission,
    serverNow: nowIso(),
  };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class TuttiFruttiService {
  async getAdminState(competitionId: string): Promise<TuttiFruttiAdminState> {
    if (!isSupabaseConfigured()) {
      return demoBuildAdminState();
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_get_tutti_frutti_state',
      { p_competition_id: competitionId }
    );
    if (error) throw new Error(error.message);
    return data as unknown as TuttiFruttiAdminState;
  }

  async getDisplayState(competitionId: string): Promise<TuttiFruttiDisplayState> {
    if (!isSupabaseConfigured()) {
      return demoBuildDisplayState();
    }
    const { data, error } = await getSupabaseClient().rpc(
      'get_tutti_frutti_display_state',
      { p_competition_id: competitionId }
    );
    if (error) throw new Error(error.message);
    return data as unknown as TuttiFruttiDisplayState;
  }

  async claimToken(
    token: string,
    deviceId: string
  ): Promise<TuttiFruttiClaimResult> {
    if (!isSupabaseConfigured()) {
      const store = readDemoTuttiFruttiStore();
      const tokenRow = store.tokens.find((item) => item.token === token);
      if (!tokenRow) {
        return { success: false, error: 'Token inválido.' };
      }
      if (
        tokenRow.claimed_device_id !== null &&
        tokenRow.claimed_device_id !== deviceId
      ) {
        return {
          success: false,
          error: 'Este enlace ya está vinculado a otro dispositivo.',
        };
      }
      if (tokenRow.claimed_device_id === null) {
        tokenRow.claimed_device_id = deviceId;
        tokenRow.claimed_at = nowIso();
        writeDemoTuttiFruttiStore(store);
      }
      const group = demoAllGroups().find(
        (item) => item.id === tokenRow.group_id
      );
      return {
        success: true,
        group: group
          ? { id: group.id, name: group.name, color: group.color }
          : undefined,
      };
    }

    const { data, error } = await getSupabaseClient().rpc(
      'claim_tutti_frutti_token',
      { p_token: token, p_device_id: deviceId }
    );
    if (error) return { success: false, error: error.message };
    const record = (data ?? {}) as Record<string, unknown>;
    if (record.success === false) {
      return {
        success: false,
        error:
          typeof record.error === 'string'
            ? record.error
            : 'No se pudo reclamar el enlace.',
      };
    }
    const groupRaw = record.group as
      | { id?: string; name?: string; color?: string }
      | undefined;
    return {
      success: true,
      group:
        groupRaw && groupRaw.id && groupRaw.name
          ? {
              id: groupRaw.id,
              name: groupRaw.name,
              color: groupRaw.color ?? '#647475',
            }
          : undefined,
    };
  }

  async getPlayerState(
    token: string,
    deviceId: string
  ): Promise<TuttiFruttiPlayerState> {
    if (!isSupabaseConfigured()) {
      return demoBuildPlayerState(token, deviceId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'get_tutti_frutti_player_state',
      { p_token: token, p_device_id: deviceId }
    );
    if (error) throw new Error(error.message);
    return data as unknown as TuttiFruttiPlayerState;
  }

  async submitAnswers(
    token: string,
    deviceId: string,
    answers: AnswerPayload[]
  ): Promise<TuttiFruttiSubmitResult> {
    if (!isSupabaseConfigured()) {
      return demoSubmitAnswers(token, deviceId, answers);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'submit_tutti_frutti_answers',
      {
        p_token: token,
        p_device_id: deviceId,
        p_answers: answers.map((answer) => ({
          roundSectionId: answer.roundSectionId,
          text: answer.text,
        })),
      }
    );
    if (error) return { success: false, error: error.message };
    const record = (data ?? {}) as Record<string, unknown>;
    if (record.success === false) {
      return {
        success: false,
        error:
          typeof record.error === 'string'
            ? record.error
            : 'No se pudieron enviar las respuestas.',
      };
    }
    return {
      success: true,
      finishOrder:
        typeof record.finishOrder === 'number'
          ? record.finishOrder
          : undefined,
      endsAt: typeof record.endsAt === 'string' ? record.endsAt : undefined,
      multiplier:
        typeof record.multiplier === 'number' ? record.multiplier : undefined,
    };
  }

  async createSection(
    competitionId: string,
    name: string
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoCreateSection(competitionId, name);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_manage_tutti_frutti_sections',
      {
        p_competition_id: competitionId,
        p_action: 'create',
        p_name: name,
      }
    );
    return parseAction(data, error, 'No se pudo crear la sección.');
  }

  async updateSection(
    competitionId: string,
    sectionId: string,
    patch: { name?: string; displayOrder?: number; isActive?: boolean }
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoUpdateSection(competitionId, sectionId, patch);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_manage_tutti_frutti_sections',
      {
        p_competition_id: competitionId,
        p_action: 'update',
        p_section_id: sectionId,
        p_name: patch.name ?? null,
        p_display_order: patch.displayOrder ?? null,
        p_is_active: patch.isActive ?? null,
      }
    );
    return parseAction(data, error, 'No se pudo actualizar la sección.');
  }

  async deleteSection(
    competitionId: string,
    sectionId: string
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      const store = readDemoTuttiFruttiStore();
      const exists = store.sections.some(
        (section) =>
          section.id === sectionId && section.competition_id === competitionId
      );
      if (!exists) {
        return { success: false, error: 'Sección no encontrada.' };
      }
      store.sections = store.sections.filter(
        (section) => section.id !== sectionId
      );
      writeDemoTuttiFruttiStore(store);
      return { success: true };
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_manage_tutti_frutti_sections',
      {
        p_competition_id: competitionId,
        p_action: 'delete',
        p_section_id: sectionId,
      }
    );
    return parseAction(data, error, 'No se pudo eliminar la sección.');
  }

  async ensureTokens(competitionId: string): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      const store = readDemoTuttiFruttiStore();
      let changed = false;
      for (const group of demoActiveGroups()) {
        const exists = store.tokens.some(
          (token) =>
            token.competition_id === competitionId &&
            token.group_id === group.id
        );
        if (exists) continue;
        store.tokens.push({
          id: `demo-token-${randomId()}`,
          competition_id: competitionId,
          group_id: group.id,
          token: `demo-tutti-token-${randomId()}`,
          claimed_device_id: null,
          claimed_at: null,
          created_at: nowIso(),
        });
        changed = true;
      }
      if (changed) writeDemoTuttiFruttiStore(store);
      return { success: true };
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_ensure_tutti_frutti_tokens',
      { p_competition_id: competitionId }
    );
    return parseAction(data, error, 'No se pudieron generar los códigos QR.');
  }

  async createMatch(
    competitionId: string,
    name: string
  ): Promise<TuttiFruttiActionResult<{ match: TuttiFruttiMatchRow }>> {
    if (!isSupabaseConfigured()) {
      return demoCreateMatch(competitionId, name);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_start_tutti_frutti_match',
      { p_competition_id: competitionId, p_name: name }
    );
    return parseAction(data, error, 'No se pudo crear la partida.');
  }

  async startRound(
    matchId: string
  ): Promise<TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }>> {
    if (!isSupabaseConfigured()) {
      return demoStartRound(matchId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_start_tutti_frutti_round',
      { p_match_id: matchId }
    );
    return parseAction(data, error, 'No se pudo iniciar la ronda.');
  }

  async lockRound(
    roundId: string,
    letter: string
  ): Promise<TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }>> {
    if (!isSupabaseConfigured()) {
      return demoLockRound(roundId, letter);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_lock_tutti_frutti_round',
      { p_round_id: roundId, p_letter: letter }
    );
    return parseAction(data, error, 'No se pudo fijar la letra de la ronda.');
  }

  async beginRound(roundId: string): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoBeginRound(roundId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_begin_tutti_frutti_round',
      { p_round_id: roundId }
    );
    return parseAction(data, error, 'No se pudo comenzar la ronda.');
  }

  async setReviewGroup(
    roundId: string,
    groupId: string
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoSetReviewGroup(roundId, groupId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_set_tutti_frutti_review_group',
      { p_round_id: roundId, p_group_id: groupId }
    );
    return parseAction(
      data,
      error,
      'No se pudo sincronizar el grupo con la pantalla.'
    );
  }

  async finishRound(roundId: string): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoFinishRound(roundId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_finish_tutti_frutti_round',
      { p_round_id: roundId }
    );
    return parseAction(data, error, 'No se pudo finalizar la ronda.');
  }

  async scoreAnswer(
    answerId: string,
    score: TuttiFruttiScore
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoScoreAnswer(answerId, score);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_score_tutti_frutti_answer',
      { p_answer_id: answerId, p_score: score }
    );
    return parseAction(data, error, 'No se pudo guardar la puntuación.');
  }

  async publishRound(roundId: string): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      return demoPublishRound(roundId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_publish_tutti_frutti_round',
      { p_round_id: roundId }
    );
    return parseAction(data, error, 'No se pudieron publicar los resultados.');
  }

  async finishMatch(
    matchId: string
  ): Promise<TuttiFruttiActionResult<{ match: TuttiFruttiMatchRow }>> {
    if (!isSupabaseConfigured()) {
      return demoFinishMatch(matchId);
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_finish_tutti_frutti_match',
      { p_match_id: matchId }
    );
    return parseAction(data, error, 'No se pudo terminar la partida.');
  }

  async setScene(
    competitionId: string,
    scene: 'tutti_frutti' | 'scoreboard'
  ): Promise<TuttiFruttiActionResult> {
    if (!isSupabaseConfigured()) {
      const current = readDemoDisplayState();
      writeDemoDisplayState({
        ...current,
        competition_id: competitionId,
        scene,
        ceremony_publication_id: null,
      });
      return { success: true };
    }
    const { data, error } = await getSupabaseClient().rpc(
      'admin_set_tutti_frutti_scene',
      { p_competition_id: competitionId, p_scene: scene }
    );
    return parseAction(data, error, 'No se pudo cambiar la proyección.');
  }
}

// ---------------------------------------------------------------------------
// Demo actions
// ---------------------------------------------------------------------------

function demoCreateSection(
  competitionId: string,
  name: string
): TuttiFruttiActionResult {
  const store = readDemoTuttiFruttiStore();
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 100) {
    return { success: false, error: 'El nombre de la sección es obligatorio.' };
  }
  if (
    store.sections.some(
      (section) =>
        section.competition_id === competitionId &&
        section.name.toLowerCase() === trimmed.toLowerCase()
    )
  ) {
    return { success: false, error: 'Ya existe una sección con ese nombre.' };
  }
  const nextOrder =
    store.sections
      .filter((section) => section.competition_id === competitionId)
      .reduce((max, section) => Math.max(max, section.display_order), -1) + 1;
  store.sections.push({
    id: `demo-sec-${randomId()}`,
    competition_id: competitionId,
    name: trimmed,
    display_order: nextOrder,
    is_active: true,
    created_at: nowIso(),
  });
  writeDemoTuttiFruttiStore(store);
  return { success: true };
}

function demoUpdateSection(
  competitionId: string,
  sectionId: string,
  patch: { name?: string; displayOrder?: number; isActive?: boolean }
): TuttiFruttiActionResult {
  const store = readDemoTuttiFruttiStore();
  const section = store.sections.find(
    (item) => item.id === sectionId && item.competition_id === competitionId
  );
  if (!section) {
    return { success: false, error: 'Sección no encontrada.' };
  }
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (trimmed.length === 0 || trimmed.length > 100) {
      return { success: false, error: 'Nombre de sección inválido.' };
    }
    if (
      store.sections.some(
        (item) =>
          item.competition_id === competitionId &&
          item.id !== sectionId &&
          item.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      return {
        success: false,
        error: 'Ya existe una sección con ese nombre.',
      };
    }
    section.name = trimmed;
  }
  if (patch.displayOrder !== undefined) section.display_order = patch.displayOrder;
  if (patch.isActive !== undefined) section.is_active = patch.isActive;
  writeDemoTuttiFruttiStore(store);
  return { success: true };
}

function demoCreateMatch(
  competitionId: string,
  name: string
): TuttiFruttiActionResult<{ match: TuttiFruttiMatchRow }> {
  const store = readDemoTuttiFruttiStore();
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 100) {
    return { success: false, error: 'El nombre de la partida es obligatorio.' };
  }
  if (
    store.matches.some(
      (match) =>
        match.competition_id === competitionId && match.status === 'active'
    )
  ) {
    return {
      success: false,
      error: 'Ya existe una partida activa. Termínala antes de crear otra.',
    };
  }
  const groups = demoActiveGroups();
  if (groups.length === 0) {
    return { success: false, error: 'No hay grupos activos para la partida.' };
  }
  if (groups.length > 10) {
    return { success: false, error: 'El máximo es de 10 grupos por partida.' };
  }

  const match: TuttiFruttiMatchRow = {
    id: `demo-match-${randomId()}`,
    competition_id: competitionId,
    name: trimmed,
    status: 'active',
    created_by: 'demo-operator',
    created_at: nowIso(),
    finished_at: null,
  };
  store.matches.push(match);
  for (const group of groups) {
    store.matchGroups.push({
      id: `demo-mg-${randomId()}`,
      match_id: match.id,
      group_id: group.id,
      group_name: group.name,
      group_color: group.color,
      group_order: group.display_order,
    });
    const hasToken = store.tokens.some(
      (token) =>
        token.competition_id === competitionId && token.group_id === group.id
    );
    if (!hasToken) {
      store.tokens.push({
        id: `demo-token-${randomId()}`,
        competition_id: competitionId,
        group_id: group.id,
        token: `demo-tutti-token-${randomId()}`,
        claimed_device_id: null,
        claimed_at: null,
        created_at: nowIso(),
      });
    }
  }
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { match } };
}

function demoStartRound(
  matchId: string
): TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }> {
  const store = readDemoTuttiFruttiStore();
  const match = store.matches.find((item) => item.id === matchId);
  if (!match) return { success: false, error: 'Partida no encontrada.' };
  if (match.status !== 'active') {
    return { success: false, error: 'La partida ya está finalizada.' };
  }
  const rounds = store.rounds
    .filter((round) => round.match_id === matchId)
    .sort((a, b) => b.round_number - a.round_number);
  const last = rounds[0];
  if (last && ['letter', 'reveal', 'playing', 'review'].includes(last.status)) {
    return {
      success: false,
      error: 'Termina o cancela la ronda actual antes de iniciar otra.',
    };
  }
  const round: TuttiFruttiRoundRow = {
    id: `demo-round-${randomId()}`,
    match_id: matchId,
    round_number: (last?.round_number ?? 0) + 1,
    letter: 'A',
    status: 'letter',
    duration_seconds: 120,
    started_at: null,
    starts_at: null,
    ends_at: null,
    finish_count: 0,
    review_group_id: null,
    created_at: nowIso(),
  };
  store.rounds.push(round);
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { round } };
}

function demoLockRound(
  roundId: string,
  letter: string
): TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }> {
  const store = readDemoTuttiFruttiStore();
  const round = store.rounds.find((item) => item.id === roundId);
  if (!round) return { success: false, error: 'Ronda no encontrada.' };
  if (round.status !== 'letter') {
    return { success: false, error: 'La letra de esta ronda ya fue fijada.' };
  }
  const normalized = letter.trim().toUpperCase();
  if (!SPANISH_ALPHABET.includes(normalized as SpanishLetter)) {
    return { success: false, error: 'Letra inválida.' };
  }
  const match = store.matches.find((item) => item.id === round.match_id);
  if (!match || match.status !== 'active') {
    return { success: false, error: 'La partida ya está finalizada.' };
  }
  const activeSections = store.sections.filter(
    (section) =>
      section.competition_id === match.competition_id && section.is_active
  );
  if (activeSections.length < TUTTI_FRUTTI_SECTIONS_PER_ROUND) {
    return {
      success: false,
      error: 'Configura al menos 7 secciones activas antes de iniciar la ronda.',
    };
  }

  const picked = shufflePick(activeSections, TUTTI_FRUTTI_SECTIONS_PER_ROUND);
  store.roundSections = store.roundSections.filter(
    (row) => row.round_id !== roundId
  );
  picked.forEach((section, index) => {
    store.roundSections.push({
      id: `demo-rs-${randomId()}`,
      round_id: roundId,
      section_id: section.id,
      section_name: section.name,
      display_order: index,
    });
  });

  round.letter = normalized;
  round.status = 'reveal';
  round.duration_seconds = 120;
  round.started_at = null;
  round.starts_at = null;
  round.ends_at = null;
  round.finish_count = 0;
  round.review_group_id = null;
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { round: { ...round } } };
}

function demoBeginRound(
  roundId: string
): TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }> {
  const store = readDemoTuttiFruttiStore();
  const round = store.rounds.find((item) => item.id === roundId);
  if (!round) return { success: false, error: 'Ronda no encontrada.' };
  if (round.status !== 'reveal') {
    return {
      success: false,
      error: 'La letra de la ronda aún no está lista o la ronda ya comenzó.',
    };
  }
  const match = store.matches.find((item) => item.id === round.match_id);
  if (!match || match.status !== 'active') {
    return { success: false, error: 'La partida ya está finalizada.' };
  }
  const sectionsCount = store.roundSections.filter(
    (row) => row.round_id === roundId
  ).length;
  if (sectionsCount < TUTTI_FRUTTI_SECTIONS_PER_ROUND) {
    return {
      success: false,
      error: 'La ronda no tiene 7 secciones sorteadas.',
    };
  }

  const now = Date.now();
  const startsAt = now + TUTTI_FRUTTI_COUNTDOWN_SECONDS * 1_000;
  round.status = 'playing';
  round.duration_seconds = 120;
  round.started_at = new Date(now).toISOString();
  round.starts_at = new Date(startsAt).toISOString();
  round.ends_at = new Date(startsAt + 120_000).toISOString();
  round.finish_count = 0;
  round.review_group_id = null;
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { round: { ...round } } };
}

function demoSetReviewGroup(
  roundId: string,
  groupId: string
): TuttiFruttiActionResult<{ round: TuttiFruttiRoundRow }> {
  const store = readDemoTuttiFruttiStore();
  const round = store.rounds.find((item) => item.id === roundId);
  if (!round) return { success: false, error: 'Ronda no encontrada.' };
  const match = store.matches.find((item) => item.id === round.match_id);
  if (!match || match.status !== 'active') {
    return { success: false, error: 'La partida ya está finalizada.' };
  }
  if (round.status !== 'review' && round.status !== 'results') {
    return {
      success: false,
      error: 'Selecciona un grupo durante la revisión o resultados de la ronda.',
    };
  }
  const belongs = store.matchGroups.some(
    (row) => row.match_id === round.match_id && row.group_id === groupId
  );
  if (!belongs) {
    return {
      success: false,
      error: 'El grupo no pertenece a esta partida.',
    };
  }
  round.review_group_id = groupId;
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { round: { ...round } } };
}

function demoFinishRound(roundId: string): TuttiFruttiActionResult {
  const store = readDemoTuttiFruttiStore();
  const round = store.rounds.find((item) => item.id === roundId);
  if (!round) return { success: false, error: 'Ronda no encontrada.' };
  if (round.status === 'letter' || round.status === 'reveal') {
    round.status = 'closed';
  } else if (round.status === 'playing') {
    round.status = 'review';
  }
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { status: round.status } };
}

function demoScoreAnswer(
  answerId: string,
  score: TuttiFruttiScore
): TuttiFruttiActionResult {
  if (![0, 50, 100].includes(score)) {
    return { success: false, error: 'Puntuación inválida.' };
  }
  const store = readDemoTuttiFruttiStore();
  const answer = store.answers.find((item) => item.id === answerId);
  if (!answer) return { success: false, error: 'Respuesta no encontrada.' };
  const submission = store.submissions.find(
    (item) => item.id === answer.submission_id
  );
  const round = submission
    ? store.rounds.find((item) => item.id === submission.round_id)
    : undefined;
  const match = round
    ? store.matches.find((item) => item.id === round.match_id)
    : undefined;
  if (!match || match.status !== 'active') {
    return { success: false, error: 'La partida ya finalizó.' };
  }
  if (!round || !['review', 'results'].includes(round.status)) {
    return {
      success: false,
      error: 'Solo se puede puntuar durante la revisión de la ronda.',
    };
  }
  answer.score = score;
  answer.scored_by = 'demo-operator';
  answer.scored_at = nowIso();
  writeDemoTuttiFruttiStore(store);
  return { success: true };
}

function demoPublishRound(roundId: string): TuttiFruttiActionResult {
  const store = readDemoTuttiFruttiStore();
  const round = store.rounds.find((item) => item.id === roundId);
  if (!round) return { success: false, error: 'Ronda no encontrada.' };
  if (round.status === 'playing' || round.status === 'letter' || round.status === 'reveal') {
    return {
      success: false,
      error: 'Finaliza la ronda antes de publicar resultados.',
    };
  }
  if (round.status === 'closed') {
    return { success: false, error: 'La ronda fue cancelada.' };
  }
  round.status = 'results';
  writeDemoTuttiFruttiStore(store);
  return { success: true };
}

function demoFinishMatch(
  matchId: string
): TuttiFruttiActionResult<{ match: TuttiFruttiMatchRow }> {
  const store = readDemoTuttiFruttiStore();
  const match = store.matches.find((item) => item.id === matchId);
  if (!match) return { success: false, error: 'Partida no encontrada.' };
  for (const round of store.rounds) {
    if (
      round.match_id === matchId &&
      ['letter', 'reveal', 'playing', 'review'].includes(round.status)
    ) {
      round.status = 'closed';
    }
  }
  match.status = 'finished';
  match.finished_at = nowIso();
  writeDemoTuttiFruttiStore(store);
  return { success: true, data: { match } };
}

function demoSubmitAnswers(
  token: string,
  deviceId: string,
  answers: AnswerPayload[]
): TuttiFruttiSubmitResult {
  const store = readDemoTuttiFruttiStore();
  const tokenRow = store.tokens.find((item) => item.token === token);
  if (!tokenRow) return { success: false, error: 'Token inválido.' };
  if (
    tokenRow.claimed_device_id !== null &&
    tokenRow.claimed_device_id !== deviceId
  ) {
    return {
      success: false,
      error: 'Este enlace ya está vinculado a otro dispositivo.',
    };
  }

  const match = store.matches
    .filter(
      (item) =>
        item.competition_id === tokenRow.competition_id &&
        item.status === 'active'
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!match) {
    return { success: false, error: 'No hay una partida activa.' };
  }

  const round = store.rounds
    .filter((item) => item.match_id === match.id)
    .sort((a, b) => b.round_number - a.round_number)[0];
  if (!round || round.status !== 'playing') {
    return { success: false, error: 'No hay una ronda en curso.' };
  }

  const nowMs = Date.now();
  if (round.starts_at) {
    const startsMs = Date.parse(round.starts_at);
    if (Number.isFinite(startsMs) && nowMs < startsMs) {
      return {
        success: false,
        error: 'La ronda aún no ha comenzado. Espera la cuenta regresiva.',
      };
    }
  }
  const endsMs = round.ends_at ? Date.parse(round.ends_at) : NaN;
  if (!Number.isFinite(endsMs) || nowMs > endsMs) {
    return { success: false, error: 'El tiempo de la ronda ha terminado.' };
  }

  const existing = store.submissions.find(
    (item) => item.round_id === round.id && item.group_id === tokenRow.group_id
  );
  if (existing) {
    return {
      success: false,
      error: 'Este grupo ya envió sus respuestas.',
    };
  }
  const deviceExisting = store.submissions.find(
    (item) => item.round_id === round.id && item.device_id === deviceId
  );
  if (deviceExisting) {
    return {
      success: false,
      error: 'Este dispositivo ya envió respuestas en esta ronda.',
    };
  }

  const finishOrder =
    store.submissions
      .filter((item) => item.round_id === round.id)
      .reduce((max, item) => Math.max(max, item.finish_order), 0) + 1;
  const submission = {
    id: `demo-sub-${randomId()}`,
    round_id: round.id,
    group_id: tokenRow.group_id,
    device_id: deviceId,
    finish_order: finishOrder,
    submitted_at: new Date(nowMs).toISOString(),
  };
  store.submissions.push(submission);

  if (tokenRow.claimed_device_id === null) {
    tokenRow.claimed_device_id = deviceId;
    tokenRow.claimed_at = new Date(nowMs).toISOString();
  }

  const answerMap = new Map<string, string>();
  for (const answer of answers) {
    answerMap.set(answer.roundSectionId, normalizeAnswerText(answer.text));
  }

  const roundSections = store.roundSections
    .filter((row) => row.round_id === round.id)
    .sort((a, b) => a.display_order - b.display_order);
  for (const section of roundSections) {
    store.answers.push({
      id: `demo-ans-${randomId()}`,
      submission_id: submission.id,
      round_section_id: section.id,
      answer_text: answerMap.get(section.id) ?? '',
      score: 0,
      scored_by: null,
      scored_at: null,
    });
  }

  round.finish_count += 1;
  const remaining = Math.max(0, endsMs - nowMs);
  round.ends_at = new Date(nowMs + Math.floor(remaining / 2)).toISOString();
  writeDemoTuttiFruttiStore(store);

  return {
    success: true,
    finishOrder,
    endsAt: round.ends_at,
    multiplier: Math.pow(2, round.finish_count),
  };
}

export const tuttiFruttiService = new TuttiFruttiService();
