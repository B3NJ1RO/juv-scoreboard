import { getSupabaseClient, isSupabaseConfigured } from './client';
import type {
  CompetitionResultRow,
  CompetitionRow,
  GroupRow,
  ScoreMovementRow,
  ScoreOperationType,
} from '@/types/database';

export class CompetitionDataService {
  /**
   * Obtiene la competencia activa actual o la más reciente.
   */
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

    if (error || !data) return null;
    return data as CompetitionRow;
  }

  /**
   * Obtiene los grupos de una competencia ordenados por puntuación.
   */
  async getGroups(competitionId: string): Promise<GroupRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('groups')
      .select('*')
      .eq('competition_id', competitionId)
      .order('score', { ascending: false })
      .order('display_order', { ascending: true });

    if (error || !data) return [];
    return data as GroupRow[];
  }

  /**
   * Obtiene el historial de movimientos de puntuación ordenados cronológicamente.
   */
  async getScoreMovements(competitionId: string, limit = 50): Promise<ScoreMovementRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('score_movements')
      .select('*')
      .eq('competition_id', competitionId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return data as ScoreMovementRow[];
  }

  /**
   * Registra un movimiento de puntuación en PostgreSQL.
   * La base de datos actualiza automáticamente el campo `score` del grupo mediante trigger.
   */
  async recordScoreMovement(payload: {
    competitionId: string;
    groupId: string;
    points: number;
    operationType: ScoreOperationType;
    createdBy: string;
    reason?: string;
  }): Promise<{ data: ScoreMovementRow | null; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { data: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client
      .from('score_movements')
      .insert({
        competition_id: payload.competitionId,
        group_id: payload.groupId,
        points: payload.points,
        operation_type: payload.operationType,
        reason: payload.reason ?? null,
        created_by: payload.createdBy,
        undone: false,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as ScoreMovementRow, error: null };
  }

  /**
   * Anula (deshace) un movimiento de puntuación existente.
   * La base de datos descuenta los puntos automáticamente mediante trigger.
   */
  async undoScoreMovement(payload: {
    movementId: string;
    undoneBy: string;
  }): Promise<{ success: boolean; error: Error | null }> {
    if (!isSupabaseConfigured()) {
      return { success: false, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { error } = await client
      .from('score_movements')
      .update({
        undone: true,
        undone_at: new Date().toISOString(),
        undone_by: payload.undoneBy,
      })
      .eq('id', payload.movementId)
      .eq('undone', false); // Garantiza que no se anule doblemente

    if (error) {
      return { success: false, error: new Error(error.message) };
    }

    return { success: true, error: null };
  }

  /**
   * Obtiene los resultados finales publicados para el podio de ceremonia.
   */
  async getCompetitionResults(competitionId: string): Promise<CompetitionResultRow[]> {
    if (!isSupabaseConfigured()) return [];
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('competition_results')
      .select('*')
      .eq('competition_id', competitionId)
      .order('rank', { ascending: true });

    if (error || !data) return [];
    return data as CompetitionResultRow[];
  }
}

export const competitionDataService = new CompetitionDataService();
