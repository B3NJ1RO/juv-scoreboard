import type { UserRole } from './auth';
import type { ScoreOperationType } from './score';

export type { ScoreOperationType };
export type { UserRole };

export type CompetitionStatus = 'draft' | 'active' | 'paused' | 'finished';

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
        };
        Returns: ScoreMovementRow;
      };
      admin_record_bulk_score: {
        Args: {
          p_competition_id: string;
          p_points: number;
          p_reason?: string | null;
        };
        Returns: ScoreMovementRow[];
      };
      admin_undo_score_movement: {
        Args: {
          p_movement_id: string;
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
    };
    Enums: {
      user_role: UserRole;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
