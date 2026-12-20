import {
  competitionDataService,
  isSupabaseConfigured,
} from '@/services/supabase';
import type {
  ScoreMovementRow,
} from '@/types/database';
import type { OfflineSnapshot, SyncAdapter } from './types';

function ensureConfigured(): void {
  if (!isSupabaseConfigured()) {
    throw Object.assign(new Error('Supabase no está configurado.'), {
      retryable: false,
    });
  }
}

export async function fetchActiveSnapshotFromServer(
  fetchedAt: string = new Date().toISOString()
): Promise<OfflineSnapshot | null> {
  ensureConfigured();
  const competition = await competitionDataService.getActiveCompetition();
  if (!competition) return null;

  const [groups, movements, profiles] = await Promise.all([
    competitionDataService.getGroups(competition.id),
    competitionDataService.getAllScoreMovements(competition.id),
    competitionDataService.getProfiles(),
  ]);

  return {
    competitionId: competition.id,
    competition,
    groups,
    movements,
    profiles,
    fetchedAt,
  };
}

export async function fetchSnapshotFromServer(
  competitionId: string,
  fetchedAt: string = new Date().toISOString()
): Promise<OfflineSnapshot | null> {
  ensureConfigured();
  const competition = await competitionDataService.getCompetitionById(
    competitionId
  );
  if (!competition) return null;

  const [groups, movements, profiles] = await Promise.all([
    competitionDataService.getGroups(competition.id),
    competitionDataService.getAllScoreMovements(competition.id),
    competitionDataService.getProfiles(),
  ]);

  return {
    competitionId: competition.id,
    competition,
    groups,
    movements,
    profiles,
    fetchedAt,
  };
}

export const supabaseSyncAdapter: SyncAdapter = {
  async recordScore(input): Promise<ScoreMovementRow> {
    ensureConfigured();
    const { data, error } = await competitionDataService.recordScoreMovement({
      groupId: input.groupId,
      points: input.points,
      operationType: input.operationType,
      reason: input.reason ?? undefined,
      clientOperationId: input.operationId,
    });
    if (error) throw error;
    if (!data) {
      throw Object.assign(
        new Error('El servidor no devolvió el movimiento registrado.'),
        { retryable: true }
      );
    }
    return data;
  },

  async recordBulkScore(input): Promise<ScoreMovementRow[]> {
    ensureConfigured();
    const { data, error } = await competitionDataService.recordBulkScore({
      competitionId: input.competitionId,
      points: input.points,
      reason: input.reason ?? undefined,
      clientOperationId: input.operationId,
    });
    if (error) throw error;
    return data;
  },

  async undoMovement(input): Promise<ScoreMovementRow> {
    ensureConfigured();
    const { data, error } = await competitionDataService.undoScoreMovement({
      movementId: input.movementId,
      clientOperationId: input.operationId,
    });
    if (error) throw error;
    if (!data) {
      throw Object.assign(
        new Error('El servidor no devolvió el movimiento revertido.'),
        { retryable: true }
      );
    }
    return data;
  },

  async fetchSnapshot(competitionId): Promise<OfflineSnapshot | null> {
    return fetchSnapshotFromServer(competitionId);
  },
};
