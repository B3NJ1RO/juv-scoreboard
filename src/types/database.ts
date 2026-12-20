import type { UserRole } from './auth';
import type { ScoreOperationType } from './score';

export type { ScoreOperationType };
export type { UserRole };

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type CompetitionStatus = 'draft' | 'active' | 'paused' | 'finished';

export type DisplayScene = 'scoreboard' | 'ceremony' | 'tutti_frutti';
export type DisplayTimerStatus = 'stopped' | 'running' | 'paused';
export type DisplayTimerAction = 'start' | 'pause' | 'resume' | 'stop' | 'add_30';

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type CompetitionRow = {
  id: string;
  name: string;
  description: string | null;
  status: CompetitionStatus;
  min_groups: number;
  max_groups: number;
  score_epoch: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type GroupRow = {
  id: string;
  competition_id: string;
  name: string;
  color: string;
  is_active: boolean;
  display_order: number;
  score: number;
  created_at: string;
  updated_at: string;
};

export type ScoreMovementRow = {
  id: string;
  competition_id: string;
  group_id: string;
  points: number;
  operation_type: ScoreOperationType;
  reason: string | null;
  created_by: string;
  undone: boolean;
  undone_at: string | null;
  undone_by: string | null;
  related_movement_id: string | null;
  score_epoch: number;
  client_operation_id?: string | null;
  undo_client_operation_id?: string | null;
  created_at: string;
};

export type CompetitionResultPublicationRow = {
  id: string;
  competition_id: string;
  publication_number: number;
  results_count: number;
  published_by: string | null;
  published_at: string;
  created_at: string;
};

export type CompetitionResultRow = {
  id: string;
  publication_id: string;
  competition_id: string;
  group_id: string;
  group_name: string;
  group_color: string;
  final_score: number;
  rank: number;
  is_tied: boolean;
  tied_with_group_ids: string[];
  published_at: string;
  created_at: string;
};

export type CompetitionScoreResetRow = {
  id: string;
  competition_id: string;
  epoch_number: number;
  reset_by: string | null;
  reset_at: string;
  previous_score_sum: number;
};

export type CompetitionDisplayStateRow = {
  competition_id: string;
  scene: DisplayScene;
  ceremony_publication_id: string | null;
  timer_status: DisplayTimerStatus;
  timer_duration_seconds: number;
  timer_remaining_seconds: number;
  timer_ends_at: string | null;
  timer_show_minutes: boolean;
  timer_sequence: number;
  timer_last_action: DisplayTimerAction | null;
  updated_by: string | null;
  updated_at: string;
};

export type DisplayControlStateRow = {
  competition_id: string;
  scene: DisplayScene;
  ceremony_publication_id: string | null;
  timer_status: DisplayTimerStatus;
  timer_duration_seconds: number;
  timer_remaining_seconds: number;
  timer_ends_at: string | null;
  timer_show_minutes: boolean;
  timer_sequence: number;
  timer_last_action: DisplayTimerAction | null;
  updated_at: string;
  server_now: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          role?: UserRole;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string | null;
          role?: UserRole;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      competitions: {
        Row: CompetitionRow;
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          status?: CompetitionStatus;
          min_groups?: number;
          max_groups?: number;
          score_epoch?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          status?: CompetitionStatus;
          min_groups?: number;
          max_groups?: number;
          score_epoch?: number;
          created_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      groups: {
        Row: GroupRow;
        Insert: {
          id?: string;
          competition_id: string;
          name: string;
          color: string;
          is_active?: boolean;
          display_order?: number;
          score?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          competition_id?: string;
          name?: string;
          color?: string;
          is_active?: boolean;
          display_order?: number;
          score?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      score_movements: {
        Row: ScoreMovementRow;
        Insert: {
          id?: string;
          competition_id: string;
          group_id: string;
          points: number;
          operation_type: ScoreOperationType;
          reason?: string | null;
          created_by: string;
          undone?: boolean;
          undone_at?: string | null;
          undone_by?: string | null;
          related_movement_id?: string | null;
          score_epoch?: number;
          client_operation_id?: string | null;
          undo_client_operation_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          competition_id?: string;
          group_id?: string;
          points?: number;
          operation_type?: ScoreOperationType;
          reason?: string | null;
          created_by?: string;
          undone?: boolean;
          undone_at?: string | null;
          undone_by?: string | null;
          related_movement_id?: string | null;
          score_epoch?: number;
          client_operation_id?: string | null;
          undo_client_operation_id?: string | null;
        };
        Relationships: [];
      };
      competition_result_publications: {
        Row: CompetitionResultPublicationRow;
        Insert: {
          id?: string;
          competition_id: string;
          publication_number: number;
          results_count: number;
          published_by?: string | null;
          published_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          competition_id?: string;
          publication_number?: number;
          results_count?: number;
          published_by?: string | null;
          published_at?: string;
        };
        Relationships: [];
      };
      competition_results: {
        Row: CompetitionResultRow;
        Insert: {
          id?: string;
          publication_id: string;
          competition_id: string;
          group_id: string;
          group_name: string;
          group_color: string;
          final_score: number;
          rank: number;
          is_tied?: boolean;
          tied_with_group_ids?: string[];
          published_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          publication_id?: string;
          competition_id?: string;
          group_id?: string;
          group_name?: string;
          group_color?: string;
          final_score?: number;
          rank?: number;
          is_tied?: boolean;
          tied_with_group_ids?: string[];
          published_at?: string;
        };
        Relationships: [];
      };
      competition_score_resets: {
        Row: CompetitionScoreResetRow;
        Insert: {
          id?: string;
          competition_id: string;
          epoch_number: number;
          reset_by?: string | null;
          reset_at?: string;
          previous_score_sum?: number;
        };
        Update: never;
        Relationships: [];
      };
      competition_display_state: {
        Row: CompetitionDisplayStateRow;
        Insert: {
          competition_id: string;
          scene?: DisplayScene;
          ceremony_publication_id?: string | null;
          timer_status?: DisplayTimerStatus;
          timer_duration_seconds?: number;
          timer_remaining_seconds?: number;
          timer_ends_at?: string | null;
          timer_show_minutes?: boolean;
          timer_sequence?: number;
          timer_last_action?: DisplayTimerAction | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: {
          scene?: DisplayScene;
          ceremony_publication_id?: string | null;
          timer_status?: DisplayTimerStatus;
          timer_duration_seconds?: number;
          timer_remaining_seconds?: number;
          timer_ends_at?: string | null;
          timer_show_minutes?: boolean;
          timer_sequence?: number;
          timer_last_action?: DisplayTimerAction | null;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_current_user_role: {
        Args: Record<string, never>;
        Returns: UserRole;
      };
      is_superadmin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_admin_or_superadmin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      can_record_scores: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      admin_record_score: {
        Args: {
          p_group_id: string;
          p_points: number;
          p_operation_type?: 'quick' | 'custom';
          p_reason?: string | null;
          p_client_operation_id?: string | null;
        };
        Returns: ScoreMovementRow;
      };
      admin_record_bulk_score: {
        Args: {
          p_competition_id: string;
          p_points: number;
          p_reason?: string | null;
          p_client_operation_id?: string | null;
        };
        Returns: ScoreMovementRow[];
      };
      admin_undo_score_movement: {
        Args: {
          p_movement_id: string;
          p_client_operation_id?: string | null;
        };
        Returns: ScoreMovementRow;
      };
      admin_create_group: {
        Args: {
          p_competition_id: string;
          p_name: string;
          p_color: string;
        };
        Returns: GroupRow;
      };
      admin_update_group: {
        Args: {
          p_group_id: string;
          p_name: string;
          p_color: string;
          p_is_active: boolean;
        };
        Returns: GroupRow;
      };
      admin_publish_competition_results: {
        Args: {
          p_competition_id: string;
          p_expected_publications: number;
        };
        Returns: CompetitionResultPublicationRow;
      };
      admin_delete_group: {
        Args: {
          p_group_id: string;
        };
        Returns: boolean;
      };
      admin_reset_scores: {
        Args: {
          p_competition_id: string;
        };
        Returns: CompetitionScoreResetRow;
      };
      admin_reorder_groups: {
        Args: {
          p_competition_id: string;
          p_group_ids: string[];
        };
        Returns: GroupRow[];
      };
      admin_delete_competition_result_publication: {
        Args: {
          p_publication_id: string;
        };
        Returns: boolean;
      };
      admin_set_display_scene: {
        Args: {
          p_competition_id: string;
          p_scene: DisplayScene;
          p_publication_id?: string | null;
        };
        Returns: CompetitionDisplayStateRow;
      };
      admin_timer_action: {
        Args: {
          p_competition_id: string;
          p_action: DisplayTimerAction;
          p_minutes?: number | null;
          p_seconds?: number | null;
        };
        Returns: CompetitionDisplayStateRow;
      };
      get_display_control_state: {
        Args: {
          p_competition_id: string;
        };
        Returns: DisplayControlStateRow[];
      };
      admin_clear_score_movements: {
        Args: {
          p_competition_id: string;
        };
        Returns: number;
      };
      // --- Tutti Frutti (migración 009) ---
      admin_get_tutti_frutti_state: {
        Args: {
          p_competition_id: string;
        };
        Returns: Json;
      };
      get_tutti_frutti_display_state: {
        Args: {
          p_competition_id: string;
        };
        Returns: Json;
      };
      claim_tutti_frutti_token: {
        Args: {
          p_token: string;
          p_device_id: string;
        };
        Returns: Json;
      };
      get_tutti_frutti_player_state: {
        Args: {
          p_token: string;
          p_device_id: string;
        };
        Returns: Json;
      };
      submit_tutti_frutti_answers: {
        Args: {
          p_token: string;
          p_device_id: string;
          p_answers: Json;
        };
        Returns: Json;
      };
      admin_manage_tutti_frutti_sections: {
        Args: {
          p_competition_id: string;
          p_action: string;
          p_section_id?: string | null;
          p_name?: string | null;
          p_display_order?: number | null;
          p_is_active?: boolean | null;
        };
        Returns: Json;
      };
      admin_ensure_tutti_frutti_tokens: {
        Args: {
          p_competition_id: string;
        };
        Returns: Json;
      };
      admin_start_tutti_frutti_match: {
        Args: {
          p_competition_id: string;
          p_name: string;
        };
        Returns: Json;
      };
      admin_start_tutti_frutti_round: {
        Args: {
          p_match_id: string;
        };
        Returns: Json;
      };
      admin_lock_tutti_frutti_round: {
        Args: {
          p_round_id: string;
          p_letter: string;
        };
        Returns: Json;
      };
      admin_begin_tutti_frutti_round: {
        Args: {
          p_round_id: string;
        };
        Returns: Json;
      };
      admin_set_tutti_frutti_review_group: {
        Args: {
          p_round_id: string;
          p_group_id: string;
        };
        Returns: Json;
      };
      admin_finish_tutti_frutti_round: {
        Args: {
          p_round_id: string;
        };
        Returns: Json;
      };
      admin_score_tutti_frutti_answer: {
        Args: {
          p_answer_id: string;
          p_score: number;
        };
        Returns: Json;
      };
      admin_publish_tutti_frutti_round: {
        Args: {
          p_round_id: string;
        };
        Returns: Json;
      };
      admin_finish_tutti_frutti_match: {
        Args: {
          p_match_id: string;
        };
        Returns: Json;
      };
      admin_set_tutti_frutti_scene: {
        Args: {
          p_competition_id: string;
          p_scene: DisplayScene;
        };
        Returns: Json;
      };
    };
    Enums: {
      user_role: UserRole;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
