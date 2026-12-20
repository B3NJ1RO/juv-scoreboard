import { getSupabaseClient, isSupabaseConfigured } from './client';
import type {
  CompetitionDisplayStateRow,
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  CompetitionRow,
  CompetitionScoreResetRow,
  DisplayControlStateRow,
  DisplayScene,
  DisplayTimerAction,
  GroupRow,
  ProfileRow,
  ScoreMovementRow,
} from '@/types/database';

export interface ServiceError extends Error {
  code?: string;
}

function toError(error: { message: string; code?: string }): ServiceError {
  const normalized = new Error(error.message) as ServiceError;
  if (error.code) normalized.code = error.code;
  return normalized;
}

export class CompetitionDataService {
  async getActiveCompetition(): Promise<CompetitionRow | null> {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('competitions')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw toError(error);
    return (data as CompetitionRow | null) ?? null;
  }

  async getCompetitionById(
    competitionId: string
  ): Promise<CompetitionRow | null> {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('competitions')
      .select('*')
      .eq('id', competitionId)
      .maybeSingle();

    if (error) throw toError(error);
    return (data as CompetitionRow | null) ?? null;
  }

  async getGroups(competitionId: string): Promise<GroupRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('groups')
      .select('*')
      .eq('competition_id', competitionId)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw toError(error);
    return (data ?? []) as GroupRow[];
  }

  async getScoreMovements(competitionId: string, limit = 50): Promise<ScoreMovementRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('score_movements')
      .select('*')
      .eq('competition_id', competitionId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw toError(error);
    return (data ?? []) as ScoreMovementRow[];
  }

  /**
   * Carga todos los movimientos de la competencia (sin tope fijo) para que las
   * franjas de /display incluyan cada movimiento no revertido de la ronda.
   */
  async getAllScoreMovements(
    competitionId: string
  ): Promise<ScoreMovementRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('score_movements')
      .select('*')
      .eq('competition_id', competitionId)
      .order('created_at', { ascending: true });

    if (error) throw toError(error);
    return (data ?? []) as ScoreMovementRow[];
  }

  async getProfiles(): Promise<ProfileRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('profiles')
      .select('*')
      .order('email', { ascending: true });

    if (error) throw toError(error);
    return (data ?? []) as ProfileRow[];
  }

  async recordScoreMovement(payload: {
    groupId: string;
    points: number;
    operationType: 'quick' | 'custom';
    reason?: string;
    clientOperationId?: string;
  }): Promise<{ data: ScoreMovementRow | null; error: ServiceError | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const args: {
      p_group_id: string;
      p_points: number;
      p_operation_type: 'quick' | 'custom';
      p_reason: string | null;
      p_client_operation_id?: string;
    } = {
      p_group_id: payload.groupId,
      p_points: payload.points,
      p_operation_type: payload.operationType,
      p_reason: payload.reason?.trim() || null,
    };
    if (payload.clientOperationId) {
      args.p_client_operation_id = payload.clientOperationId;
    }

    const { data, error } = await client.rpc('admin_record_score', args);

    if (error) {
      return { data: null, error: toError(error) };
    }

    return { data: (data as ScoreMovementRow | null) ?? null, error: null };
  }

  async recordBulkScore(payload: {
    competitionId: string;
    points: number;
    reason?: string;
    clientOperationId?: string;
  }): Promise<{ data: ScoreMovementRow[]; error: ServiceError | null }> {
    if (!isSupabaseConfigured()) {
      return { data: [], error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const args: {
      p_competition_id: string;
      p_points: number;
      p_reason: string | null;
      p_client_operation_id?: string;
    } = {
      p_competition_id: payload.competitionId,
      p_points: payload.points,
      p_reason: payload.reason?.trim() || null,
    };
    if (payload.clientOperationId) {
      args.p_client_operation_id = payload.clientOperationId;
    }

    const { data, error } = await client.rpc('admin_record_bulk_score', args);

    if (error) {
      return { data: [], error: toError(error) };
    }

    return { data: (data ?? []) as ScoreMovementRow[], error: null };
  }

  async undoScoreMovement(payload: {
    movementId: string;
    clientOperationId?: string;
  }): Promise<{ data: ScoreMovementRow | null; error: ServiceError | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const args: { p_movement_id: string; p_client_operation_id?: string } = {
      p_movement_id: payload.movementId,
    };
    if (payload.clientOperationId) {
      args.p_client_operation_id = payload.clientOperationId;
    }

    const { data, error } = await client.rpc('admin_undo_score_movement', args);

    if (error) {
      return { data: null, error: toError(error) };
    }

    return { data: (data as ScoreMovementRow | null) ?? null, error: null };
  }

  async createGroup(payload: {
    competitionId: string;
    name: string;
    color: string;
  }): Promise<{ data: GroupRow | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_create_group', {
      p_competition_id: payload.competitionId,
      p_name: payload.name,
      p_color: payload.color,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return { data: (data as GroupRow | null) ?? null, error: null };
  }

  async updateGroup(payload: {
    groupId: string;
    name: string;
    color: string;
    isActive: boolean;
  }): Promise<{ data: GroupRow | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_update_group', {
      p_group_id: payload.groupId,
      p_name: payload.name,
      p_color: payload.color,
      p_is_active: payload.isActive,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return { data: (data as GroupRow | null) ?? null, error: null };
  }

  async deleteGroup(payload: {
    groupId: string;
  }): Promise<{ success: boolean; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { success: false, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_delete_group', {
      p_group_id: payload.groupId,
    });

    if (error) {
      return { success: false, error: toError(error) };
    }

    return { success: data === true, error: null };
  }

  async getCompetitionResultPublications(
    competitionId: string
  ): Promise<CompetitionResultPublicationRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('competition_result_publications')
      .select('*')
      .eq('competition_id', competitionId)
      .order('publication_number', { ascending: false });

    if (error) throw toError(error);
    return (data ?? []) as CompetitionResultPublicationRow[];
  }

  async getCompetitionResults(
    competitionId: string,
    publicationId?: string
  ): Promise<CompetitionResultRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    let resolvedPublicationId = publicationId;
    if (!resolvedPublicationId) {
      const { data: latestPublication, error: publicationError } = await client
        .from('competition_result_publications')
        .select('id')
        .eq('competition_id', competitionId)
        .order('publication_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (publicationError) throw toError(publicationError);
      if (!latestPublication) return [];
      resolvedPublicationId = (latestPublication as { id: string }).id;
    }

    const { data, error } = await client
      .from('competition_results')
      .select('*')
      .eq('competition_id', competitionId)
      .eq('publication_id', resolvedPublicationId)
      .order('rank', { ascending: true })
      .order('group_name', { ascending: true });

    if (error) throw toError(error);
    return (data ?? []) as CompetitionResultRow[];
  }

  async getLatestPublishedResults(competitionId: string): Promise<{
    publication: CompetitionResultPublicationRow | null;
    results: CompetitionResultRow[];
  }> {
    if (!isSupabaseConfigured()) {
      return { publication: null, results: [] };
    }
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('competition_result_publications')
      .select('*')
      .eq('competition_id', competitionId)
      .order('publication_number', { ascending: false })
      .limit(1);

    if (error) throw toError(error);

    const publication =
      ((data ?? []) as CompetitionResultPublicationRow[])[0] ?? null;
    if (!publication) {
      return { publication: null, results: [] };
    }

    const results = await this.getCompetitionResults(
      competitionId,
      publication.id
    );
    return { publication, results };
  }

  async publishCompetitionResults(payload: {
    competitionId: string;
    expectedPublications: number;
  }): Promise<{
    data: CompetitionResultPublicationRow | null;
    error: Error | null;
  }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc(
      'admin_publish_competition_results',
      {
        p_competition_id: payload.competitionId,
        p_expected_publications: payload.expectedPublications,
      }
    );

    if (error) {
      return { data: null, error: toError(error) };
    }

    return {
      data: (data as CompetitionResultPublicationRow | null) ?? null,
      error: null,
    };
  }

  async deleteCompetitionResultPublication(payload: {
    publicationId: string;
  }): Promise<{ success: boolean; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { success: false, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc(
      'admin_delete_competition_result_publication',
      { p_publication_id: payload.publicationId }
    );

    if (error) {
      return { success: false, error: toError(error) };
    }

    return { success: data === true, error: null };
  }

  async resetScores(payload: {
    competitionId: string;
  }): Promise<{ data: CompetitionScoreResetRow | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_reset_scores', {
      p_competition_id: payload.competitionId,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return {
      data: (data as CompetitionScoreResetRow | null) ?? null,
      error: null,
    };
  }

  async reorderGroups(payload: {
    competitionId: string;
    groupIds: string[];
  }): Promise<{ data: GroupRow[]; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: [], error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_reorder_groups', {
      p_competition_id: payload.competitionId,
      p_group_ids: payload.groupIds,
    });

    if (error) {
      return { data: [], error: toError(error) };
    }

    return { data: (data ?? []) as GroupRow[], error: null };
  }

  async getDisplayControlState(
    competitionId: string
  ): Promise<{ data: DisplayControlStateRow | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('get_display_control_state', {
      p_competition_id: competitionId,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    const rows = (data ?? []) as DisplayControlStateRow[];
    return { data: rows[0] ?? null, error: null };
  }

  async setDisplayScene(payload: {
    competitionId: string;
    scene: DisplayScene;
    publicationId?: string | null;
  }): Promise<{
    data: CompetitionDisplayStateRow | null;
    error: Error | null;
  }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_set_display_scene', {
      p_competition_id: payload.competitionId,
      p_scene: payload.scene,
      p_publication_id: payload.publicationId ?? null,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return {
      data: (data as CompetitionDisplayStateRow | null) ?? null,
      error: null,
    };
  }

  async timerAction(payload: {
    competitionId: string;
    action: DisplayTimerAction;
    minutes?: number | null;
    seconds?: number | null;
  }): Promise<{
    data: CompetitionDisplayStateRow | null;
    error: Error | null;
  }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_timer_action', {
      p_competition_id: payload.competitionId,
      p_action: payload.action,
      p_minutes: payload.minutes ?? null,
      p_seconds: payload.seconds ?? null,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return {
      data: (data as CompetitionDisplayStateRow | null) ?? null,
      error: null,
    };
  }

  async clearScoreMovements(payload: {
    competitionId: string;
  }): Promise<{ data: number | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_clear_score_movements', {
      p_competition_id: payload.competitionId,
    });

    if (error) {
      return { data: null, error: toError(error) };
    }

    return {
      data: (data as unknown as number | null) ?? null,
      error: null,
    };
  }
}

export const competitionDataService = new CompetitionDataService();
