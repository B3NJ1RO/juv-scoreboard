import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './client';
import type {
  CompetitionDisplayStateRow,
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  CompetitionRow,
  GroupRow,
  ScoreMovementRow,
} from '@/types/database';

export type RealtimeSubscriptionStatus = 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR' | 'DISCONNECTED';

export interface RealtimeScoreboardCallbacks {
  onGroupChange?: (payload: RealtimePostgresChangesPayload<GroupRow>) => void;
  onMovementChange?: (payload: RealtimePostgresChangesPayload<ScoreMovementRow>) => void;
  onCompetitionChange?: (payload: RealtimePostgresChangesPayload<CompetitionRow>) => void;
  onResultChange?: (payload: RealtimePostgresChangesPayload<CompetitionResultRow>) => void;
  onPublicationChange?: (
    payload: RealtimePostgresChangesPayload<CompetitionResultPublicationRow>
  ) => void;
  onDisplayStateChange?: (
    payload: RealtimePostgresChangesPayload<CompetitionDisplayStateRow>
  ) => void;
  onStatusChange?: (status: RealtimeSubscriptionStatus) => void;
}

export class RealtimeService {
  private activeChannels: Map<string, RealtimeChannel> = new Map();
  private sequence = 0;

  /**
   * Suscribe a eventos en tiempo real de una competencia específica.
   * Escucha cambios en grupos, movimientos de puntuación, estado de competencia y resultados.
   */
  subscribeToCompetition(
    competitionId: string,
    callbacks: RealtimeScoreboardCallbacks
  ): { channelName: string; unsubscribe: () => Promise<void> } {
    const channelName = `competition-${competitionId}-${++this.sequence}`;

    if (!isSupabaseConfigured()) {
      callbacks.onStatusChange?.('DISCONNECTED');
      return {
        channelName,
        unsubscribe: async () => {},
      };
    }

    const client = getSupabaseClient();

    // Reutilizar o cancelar canal previo con el mismo nombre
    if (this.activeChannels.has(channelName)) {
      const prevChannel = this.activeChannels.get(channelName)!;
      void client.removeChannel(prevChannel);
      this.activeChannels.delete(channelName);
    }

    const channel = client.channel(channelName, {
      config: {
        broadcast: { ack: true },
        presence: { key: competitionId },
      },
    });

    // 1. Escuchar cambios en grupos de la competencia
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'groups',
        filter: `competition_id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onGroupChange?.(payload as RealtimePostgresChangesPayload<GroupRow>);
      }
    );

    // 2. Escuchar nuevos movimientos o anulaciones (undo) de puntuación
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'score_movements',
        filter: `competition_id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onMovementChange?.(payload as RealtimePostgresChangesPayload<ScoreMovementRow>);
      }
    );

    // 3. Escuchar cambios de estado en la competencia (iniciada, pausada, finalizada)
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'competitions',
        filter: `id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onCompetitionChange?.(payload as RealtimePostgresChangesPayload<CompetitionRow>);
      }
    );

    // 4. Escuchar publicación de resultados de podio / ceremonia
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'competition_results',
        filter: `competition_id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onResultChange?.(payload as RealtimePostgresChangesPayload<CompetitionResultRow>);
      }
    );

    // 5. Escuchar altas/bajas de versiones publicadas
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'competition_result_publications',
        filter: `competition_id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onPublicationChange?.(
          payload as RealtimePostgresChangesPayload<CompetitionResultPublicationRow>
        );
      }
    );

    // 6. Escuchar escena de proyección y contador compartido
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'competition_display_state',
        filter: `competition_id=eq.${competitionId}`,
      },
      (payload) => {
        callbacks.onDisplayStateChange?.(
          payload as RealtimePostgresChangesPayload<CompetitionDisplayStateRow>
        );
      }
    );

    // Manejo de estado de la conexión WebSocket
    channel.subscribe((status) => {
      callbacks.onStatusChange?.(status as RealtimeSubscriptionStatus);
    });

    this.activeChannels.set(channelName, channel);

    return {
      channelName,
      unsubscribe: async () => {
        if (this.activeChannels.get(channelName) === channel) {
          this.activeChannels.delete(channelName);
        }
        await client.removeChannel(channel);
      },
    };
  }

  /**
   * Limpia y desconecta todos los canales WebSocket activos.
   */
  async unsubscribeAll(): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    for (const [name, channel] of this.activeChannels) {
      await client.removeChannel(channel);
      this.activeChannels.delete(name);
    }
  }
}

export const realtimeService = new RealtimeService();
