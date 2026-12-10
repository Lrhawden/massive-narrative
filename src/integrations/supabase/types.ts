export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      effect_definitions: {
        Row: {
          body: string | null
          category: string
          created_at: string
          default_duration: number | null
          default_start_turn: number
          event_id: string
          id: string
          target_type: string
          title: string
          trigger_match_id: string | null
          trigger_outcome: string | null
          trigger_system_id: string | null
          visibility: string
        }
        Insert: {
          body?: string | null
          category?: string
          created_at?: string
          default_duration?: number | null
          default_start_turn?: number
          event_id: string
          id?: string
          target_type?: string
          title: string
          trigger_match_id?: string | null
          trigger_outcome?: string | null
          trigger_system_id?: string | null
          visibility?: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          default_duration?: number | null
          default_start_turn?: number
          event_id?: string
          id?: string
          target_type?: string
          title?: string
          trigger_match_id?: string | null
          trigger_outcome?: string | null
          trigger_system_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "effect_definitions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effect_definitions_trigger_match_id_fkey"
            columns: ["trigger_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effect_definitions_trigger_system_id_fkey"
            columns: ["trigger_system_id"]
            isOneToOne: false
            referencedRelation: "game_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      effects: {
        Row: {
          body: string | null
          category: string
          created_at: string
          created_by: string | null
          duration_turns: number | null
          event_id: string
          id: string
          media_id: string | null
          source_definition_id: string | null
          source_match_id: string | null
          starts_on_turn: number
          status: string
          target_faction_id: string | null
          target_player_id: string | null
          target_type: string
          title: string
          visibility: string
        }
        Insert: {
          body?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          duration_turns?: number | null
          event_id: string
          id?: string
          media_id?: string | null
          source_definition_id?: string | null
          source_match_id?: string | null
          starts_on_turn?: number
          status?: string
          target_faction_id?: string | null
          target_player_id?: string | null
          target_type?: string
          title: string
          visibility?: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          duration_turns?: number | null
          event_id?: string
          id?: string
          media_id?: string | null
          source_definition_id?: string | null
          source_match_id?: string | null
          starts_on_turn?: number
          status?: string
          target_faction_id?: string | null
          target_player_id?: string | null
          target_type?: string
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "effects_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effects_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effects_source_definition_id_fkey"
            columns: ["source_definition_id"]
            isOneToOne: false
            referencedRelation: "effect_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effects_source_match_id_fkey"
            columns: ["source_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effects_target_faction_id_fkey"
            columns: ["target_faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "effects_target_player_id_fkey"
            columns: ["target_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      event_staff: {
        Row: {
          created_at: string
          event_id: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_staff_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          created_by: string
          current_turn: number
          display_enabled: boolean
          display_show_factions: boolean
          display_token: string | null
          faction_cap: number | null
          faction_cap_enabled: boolean
          final_turn: number | null
          id: string
          name: string
          outcome_condition_id: string | null
          outcome_declared_at: string | null
          outcome_turn: number | null
          player_cap: number | null
          player_cap_enabled: boolean
          player_share_cap: number | null
          player_share_cap_enabled: boolean
          player_turn_cap: number | null
          player_turn_cap_enabled: boolean
          released_on_declare: string[] | null
          status: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          current_turn?: number
          display_enabled?: boolean
          display_show_factions?: boolean
          display_token?: string | null
          faction_cap?: number | null
          faction_cap_enabled?: boolean
          final_turn?: number | null
          id?: string
          name: string
          outcome_condition_id?: string | null
          outcome_declared_at?: string | null
          outcome_turn?: number | null
          player_cap?: number | null
          player_cap_enabled?: boolean
          player_share_cap?: number | null
          player_share_cap_enabled?: boolean
          player_turn_cap?: number | null
          player_turn_cap_enabled?: boolean
          released_on_declare?: string[] | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          current_turn?: number
          display_enabled?: boolean
          display_show_factions?: boolean
          display_token?: string | null
          faction_cap?: number | null
          faction_cap_enabled?: boolean
          final_turn?: number | null
          id?: string
          name?: string
          outcome_condition_id?: string | null
          outcome_declared_at?: string | null
          outcome_turn?: number | null
          player_cap?: number | null
          player_cap_enabled?: boolean
          player_share_cap?: number | null
          player_share_cap_enabled?: boolean
          player_turn_cap?: number | null
          player_turn_cap_enabled?: boolean
          released_on_declare?: string[] | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_outcome_condition_id_fkey"
            columns: ["outcome_condition_id"]
            isOneToOne: false
            referencedRelation: "victory_conditions"
            referencedColumns: ["id"]
          },
        ]
      }
      factions: {
        Row: {
          colour: string
          created_at: string
          event_id: string
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          colour?: string
          created_at?: string
          event_id: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          colour?: string
          created_at?: string
          event_id?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "factions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      game_systems: {
        Row: {
          created_at: string
          event_id: string
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_systems_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      match_participants: {
        Row: {
          created_at: string
          id: string
          match_id: string
          outcome: string | null
          player_id: string
          role: string
        }
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          outcome?: string | null
          player_id: string
          role?: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          outcome?: string | null
          player_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_participants_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_participants_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          event_id: string
          id: string
          mission: string | null
          name: string
          status: string
          system_id: string | null
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          mission?: string | null
          name: string
          status?: string
          system_id?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          mission?: string | null
          name?: string
          status?: string
          system_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "game_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      media: {
        Row: {
          alt_text: string | null
          caption: string | null
          created_at: string
          duration_ms: number | null
          event_id: string
          file_size: number | null
          height: number | null
          id: string
          kind: string
          mime_type: string | null
          pending_upload: boolean
          ref: string | null
          storage_path: string | null
          uploaded_by: string | null
          width: number | null
        }
        Insert: {
          alt_text?: string | null
          caption?: string | null
          created_at?: string
          duration_ms?: number | null
          event_id: string
          file_size?: number | null
          height?: number | null
          id?: string
          kind: string
          mime_type?: string | null
          pending_upload?: boolean
          ref?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          caption?: string | null
          created_at?: string
          duration_ms?: number | null
          event_id?: string
          file_size?: number | null
          height?: number | null
          id?: string
          kind?: string
          mime_type?: string | null
          pending_upload?: boolean
          ref?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      moments: {
        Row: {
          caption: string | null
          created_at: string
          event_id: string
          faction_id: string | null
          hidden: boolean
          id: string
          media_id: string
          pinned: boolean
          player_id: string | null
          tag: string | null
          turn: number
        }
        Insert: {
          caption?: string | null
          created_at?: string
          event_id: string
          faction_id?: string | null
          hidden?: boolean
          id?: string
          media_id: string
          pinned?: boolean
          player_id?: string | null
          tag?: string | null
          turn: number
        }
        Update: {
          caption?: string | null
          created_at?: string
          event_id?: string
          faction_id?: string | null
          hidden?: boolean
          id?: string
          media_id?: string
          pinned?: boolean
          player_id?: string | null
          tag?: string | null
          turn?: number
        }
        Relationships: [
          {
            foreignKeyName: "moments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moments_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moments_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moments_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      objective_claims: {
        Row: {
          cap_applied: string | null
          claimed_on_turn: number
          created_at: string
          event_id: string
          id: string
          notes: string | null
          objective_id: string
          player_id: string
          points_awarded: number | null
          points_refused: number | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          score_event_id: string | null
          status: string
        }
        Insert: {
          cap_applied?: string | null
          claimed_on_turn: number
          created_at?: string
          event_id: string
          id?: string
          notes?: string | null
          objective_id: string
          player_id: string
          points_awarded?: number | null
          points_refused?: number | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score_event_id?: string | null
          status?: string
        }
        Update: {
          cap_applied?: string | null
          claimed_on_turn?: number
          created_at?: string
          event_id?: string
          id?: string
          notes?: string | null
          objective_id?: string
          player_id?: string
          points_awarded?: number | null
          points_refused?: number | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          score_event_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "objective_claims_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objective_claims_objective_id_fkey"
            columns: ["objective_id"]
            isOneToOne: false
            referencedRelation: "objectives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objective_claims_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objective_claims_score_event_id_fkey"
            columns: ["score_event_id"]
            isOneToOne: false
            referencedRelation: "score_events"
            referencedColumns: ["id"]
          },
        ]
      }
      objectives: {
        Row: {
          assigned_faction_id: string | null
          assigned_player_id: string | null
          body: string | null
          claim_limit: string
          created_at: string
          event_id: string
          id: string
          media_id: string | null
          points: number
          status: string
          title: string
          visibility: string
        }
        Insert: {
          assigned_faction_id?: string | null
          assigned_player_id?: string | null
          body?: string | null
          claim_limit?: string
          created_at?: string
          event_id: string
          id?: string
          media_id?: string | null
          points?: number
          status?: string
          title: string
          visibility?: string
        }
        Update: {
          assigned_faction_id?: string | null
          assigned_player_id?: string | null
          body?: string | null
          claim_limit?: string
          created_at?: string
          event_id?: string
          id?: string
          media_id?: string | null
          points?: number
          status?: string
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "objectives_assigned_faction_id_fkey"
            columns: ["assigned_faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objectives_assigned_player_id_fkey"
            columns: ["assigned_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objectives_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objectives_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          auth_user_id: string | null
          avatar_media_id: string | null
          cap_override: number | null
          created_at: string
          display_name: string
          event_id: string
          faction_id: string | null
          id: string
          last_seen: string | null
          login_code: string
        }
        Insert: {
          auth_user_id?: string | null
          avatar_media_id?: string | null
          cap_override?: number | null
          created_at?: string
          display_name: string
          event_id: string
          faction_id?: string | null
          id?: string
          last_seen?: string | null
          login_code: string
        }
        Update: {
          auth_user_id?: string | null
          avatar_media_id?: string | null
          cap_override?: number | null
          created_at?: string
          display_name?: string
          event_id?: string
          faction_id?: string | null
          id?: string
          last_seen?: string | null
          login_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_avatar_media_id_fkey"
            columns: ["avatar_media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "players_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
        ]
      }
      post_media: {
        Row: {
          created_at: string
          id: string
          media_id: string
          position: number
          post_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          media_id: string
          position?: number
          post_id: string
        }
        Update: {
          created_at?: string
          id?: string
          media_id?: string
          position?: number
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_media_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_media_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reads: {
        Row: {
          id: string
          player_id: string
          post_id: string
          read_at: string
        }
        Insert: {
          id?: string
          player_id: string
          post_id: string
          read_at?: string
        }
        Update: {
          id?: string
          player_id?: string
          post_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reads_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_reads_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          archived_at: string | null
          author_id: string | null
          body: string | null
          created_at: string
          deleted_at: string | null
          event_id: string
          expires_at: string | null
          expires_on_turn: number | null
          fires_on_turn: number | null
          hero_media_id: string | null
          id: string
          mode: string
          pinned: boolean
          reveal_delay_ms: number
          reveal_mode: string
          sender_id: string | null
          sent_at: string | null
          status: string
          target_faction_id: string | null
          target_player_id: string | null
          target_type: string
          title: string
          visible_from: string | null
        }
        Insert: {
          archived_at?: string | null
          author_id?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          event_id: string
          expires_at?: string | null
          expires_on_turn?: number | null
          fires_on_turn?: number | null
          hero_media_id?: string | null
          id?: string
          mode?: string
          pinned?: boolean
          reveal_delay_ms?: number
          reveal_mode?: string
          sender_id?: string | null
          sent_at?: string | null
          status?: string
          target_faction_id?: string | null
          target_player_id?: string | null
          target_type?: string
          title: string
          visible_from?: string | null
        }
        Update: {
          archived_at?: string | null
          author_id?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          event_id?: string
          expires_at?: string | null
          expires_on_turn?: number | null
          fires_on_turn?: number | null
          hero_media_id?: string | null
          id?: string
          mode?: string
          pinned?: boolean
          reveal_delay_ms?: number
          reveal_mode?: string
          sender_id?: string | null
          sent_at?: string | null
          status?: string
          target_faction_id?: string | null
          target_player_id?: string | null
          target_type?: string
          title?: string
          visible_from?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_hero_media_id_fkey"
            columns: ["hero_media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "senders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_target_faction_id_fkey"
            columns: ["target_faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_target_player_id_fkey"
            columns: ["target_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          is_admin: boolean
        }
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          is_admin?: boolean
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          is_admin?: boolean
        }
        Relationships: []
      }
      results: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          match_id: string
          notes: string | null
          reject_reason: string | null
          status: string
          submitted_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          match_id: string
          notes?: string | null
          reject_reason?: string | null
          status?: string
          submitted_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          match_id?: string
          notes?: string | null
          reject_reason?: string | null
          status?: string
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "results_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      rules_entries: {
        Row: {
          available_from_turn: number | null
          body: string
          category: string
          created_at: string
          enabled: boolean
          event_id: string
          faction_id: string | null
          id: string
          media_id: string | null
          pinned: boolean
          sort_order: number
          stat_block: Json | null
          summary: string | null
          title: string
          visibility: string
        }
        Insert: {
          available_from_turn?: number | null
          body: string
          category?: string
          created_at?: string
          enabled?: boolean
          event_id: string
          faction_id?: string | null
          id?: string
          media_id?: string | null
          pinned?: boolean
          sort_order?: number
          stat_block?: Json | null
          summary?: string | null
          title: string
          visibility?: string
        }
        Update: {
          available_from_turn?: number | null
          body?: string
          category?: string
          created_at?: string
          enabled?: boolean
          event_id?: string
          faction_id?: string | null
          id?: string
          media_id?: string | null
          pinned?: boolean
          sort_order?: number
          stat_block?: Json | null
          summary?: string | null
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "rules_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rules_entries_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rules_entries_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
        ]
      }
      score_events: {
        Row: {
          awarded_on_turn: number | null
          cap_applied: string | null
          created_at: string
          event_id: string
          faction_id: string | null
          id: string
          player_id: string | null
          points: number
          reason: string | null
          released_on_turn: number | null
          requested_points: number | null
          sealed: boolean
          source_match_id: string | null
          unsealed_at: string | null
          visibility: string
        }
        Insert: {
          awarded_on_turn?: number | null
          cap_applied?: string | null
          created_at?: string
          event_id: string
          faction_id?: string | null
          id?: string
          player_id?: string | null
          points?: number
          reason?: string | null
          released_on_turn?: number | null
          requested_points?: number | null
          sealed?: boolean
          source_match_id?: string | null
          unsealed_at?: string | null
          visibility?: string
        }
        Update: {
          awarded_on_turn?: number | null
          cap_applied?: string | null
          created_at?: string
          event_id?: string
          faction_id?: string | null
          id?: string
          player_id?: string | null
          points?: number
          reason?: string | null
          released_on_turn?: number | null
          requested_points?: number | null
          sealed?: boolean
          source_match_id?: string | null
          unsealed_at?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "score_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_source_match_id_fkey"
            columns: ["source_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      senders: {
        Row: {
          accent_colour: string
          avatar_media_id: string | null
          created_at: string
          event_id: string
          faction_id: string | null
          id: string
          name: string
          title: string | null
        }
        Insert: {
          accent_colour?: string
          avatar_media_id?: string | null
          created_at?: string
          event_id: string
          faction_id?: string | null
          id?: string
          name: string
          title?: string | null
        }
        Update: {
          accent_colour?: string
          avatar_media_id?: string | null
          created_at?: string
          event_id?: string
          faction_id?: string | null
          id?: string
          name?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "senders_avatar_media_fk"
            columns: ["avatar_media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "senders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "senders_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_allowlist: {
        Row: {
          created_at: string
          email: string
          role: string
        }
        Insert: {
          created_at?: string
          email: string
          role?: string
        }
        Update: {
          created_at?: string
          email?: string
          role?: string
        }
        Relationships: []
      }
      tracker_items: {
        Row: {
          detail: string | null
          held_by: string | null
          hidden: boolean
          id: string
          label: string
          sort_order: number
          state: string
          tracker_id: string
        }
        Insert: {
          detail?: string | null
          held_by?: string | null
          hidden?: boolean
          id?: string
          label: string
          sort_order?: number
          state: string
          tracker_id: string
        }
        Update: {
          detail?: string | null
          held_by?: string | null
          hidden?: boolean
          id?: string
          label?: string
          sort_order?: number
          state?: string
          tracker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracker_items_held_by_fkey"
            columns: ["held_by"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_items_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      tracker_log: {
        Row: {
          changed_by: string | null
          created_at: string
          event_id: string
          faction_id: string | null
          from_value: string | null
          id: string
          item_id: string | null
          reason: string | null
          to_value: string | null
          tracker_id: string
          turn: number
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          event_id: string
          faction_id?: string | null
          from_value?: string | null
          id?: string
          item_id?: string | null
          reason?: string | null
          to_value?: string | null
          tracker_id: string
          turn: number
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          event_id?: string
          faction_id?: string | null
          from_value?: string | null
          id?: string
          item_id?: string | null
          reason?: string | null
          to_value?: string | null
          tracker_id?: string
          turn?: number
        }
        Relationships: [
          {
            foreignKeyName: "tracker_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_log_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_log_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "tracker_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_log_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      tracker_requests: {
        Row: {
          created_at: string
          event_id: string
          id: string
          item_id: string | null
          note: string | null
          player_id: string
          requested_value: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tracker_id: string
          turn: number
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          item_id?: string | null
          note?: string | null
          player_id: string
          requested_value?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tracker_id: string
          turn?: number
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          item_id?: string | null
          note?: string | null
          player_id?: string
          requested_value?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tracker_id?: string
          turn?: number
        }
        Relationships: [
          {
            foreignKeyName: "tracker_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "tracker_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_requests_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      tracker_values: {
        Row: {
          faction_id: string | null
          id: string
          tracker_id: string
          value: number
        }
        Insert: {
          faction_id?: string | null
          id?: string
          tracker_id: string
          value?: number
        }
        Update: {
          faction_id?: string | null
          id?: string
          tracker_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "tracker_values_faction_id_fkey"
            columns: ["faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracker_values_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      trackers: {
        Row: {
          created_at: string
          enabled: boolean
          event_id: string
          id: string
          kind: string
          name: string
          points_per_unit: number | null
          points_state: string | null
          scope: string
          show_on_display: boolean
          show_to_players: boolean
          sort_order: number
          states: Json | null
          target: number | null
          visibility: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          event_id: string
          id?: string
          kind: string
          name: string
          points_per_unit?: number | null
          points_state?: string | null
          scope?: string
          show_on_display?: boolean
          show_to_players?: boolean
          sort_order?: number
          states?: Json | null
          target?: number | null
          visibility?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          event_id?: string
          id?: string
          kind?: string
          name?: string
          points_per_unit?: number | null
          points_state?: string | null
          scope?: string
          show_on_display?: boolean
          show_to_players?: boolean
          sort_order?: number
          states?: Json | null
          target?: number | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "trackers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      turn_log: {
        Row: {
          changes: Json
          created_at: string
          created_by: string | null
          event_id: string
          id: string
          turn: number
        }
        Insert: {
          changes?: Json
          created_at?: string
          created_by?: string | null
          event_id: string
          id?: string
          turn: number
        }
        Update: {
          changes?: Json
          created_at?: string
          created_by?: string | null
          event_id?: string
          id?: string
          turn?: number
        }
        Relationships: [
          {
            foreignKeyName: "turn_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      victory_conditions: {
        Row: {
          auto_check: Json | null
          check_from_turn: number | null
          created_at: string
          enabled: boolean
          event_id: string
          flavour: string | null
          id: string
          name: string
          post_delay_seconds: number
          post_ids: string[]
          sort_order: number
          tier: string
          winner_faction_id: string | null
        }
        Insert: {
          auto_check?: Json | null
          check_from_turn?: number | null
          created_at?: string
          enabled?: boolean
          event_id: string
          flavour?: string | null
          id?: string
          name: string
          post_delay_seconds?: number
          post_ids?: string[]
          sort_order?: number
          tier: string
          winner_faction_id?: string | null
        }
        Update: {
          auto_check?: Json | null
          check_from_turn?: number | null
          created_at?: string
          enabled?: boolean
          event_id?: string
          flavour?: string | null
          id?: string
          name?: string
          post_delay_seconds?: number
          post_ids?: string[]
          sort_order?: number
          tier?: string
          winner_faction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "victory_conditions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "victory_conditions_winner_faction_id_fkey"
            columns: ["winner_faction_id"]
            isOneToOne: false
            referencedRelation: "factions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_tracker_value: {
        Args: {
          _delta: number
          _faction_id: string
          _reason?: string
          _tracker_id: string
        }
        Returns: Json
      }
      advance_turn: { Args: { _event_id: string }; Returns: Json }
      apply_score_caps: {
        Args: {
          _bypass?: boolean
          _event_id: string
          _faction_id: string
          _player_id: string
          _points: number
          _reason: string
          _release?: boolean
          _sealed?: boolean
          _source_match_id?: string
          _turn: number
          _visibility: string
        }
        Returns: Json
      }
      approve_objective_claim: {
        Args: { _claim_id: string; _points?: number }
        Returns: Json
      }
      approve_result: {
        Args: { _effects: Json; _notes: string; _result_id: string }
        Returns: Json
      }
      approve_tracker_request: {
        Args: { _request_id: string; _value?: string }
        Returns: Json
      }
      call_final_turn: {
        Args: { _event_id: string; _post_id?: string }
        Returns: Json
      }
      cancel_final_turn: { Args: { _event_id: string }; Returns: Json }
      claim_objective: {
        Args: { _notes?: string; _objective_id: string }
        Returns: string
      }
      clone_event: {
        Args: { _name: string; _opts?: Json; _source_id: string }
        Returns: string
      }
      configure_display: {
        Args: { _enabled: boolean; _event_id: string; _regenerate?: boolean }
        Returns: Json
      }
      current_user_is_allowed: { Args: never; Returns: boolean }
      declare_outcome: {
        Args: { _condition_id: string; _event_id: string }
        Returns: Json
      }
      delete_event: { Args: { _event_id: string }; Returns: Json }
      display_feed: { Args: { _token: string }; Returns: Json }
      display_trackers: { Args: { _event_id: string }; Returns: Json }
      export_campaign: { Args: { _event_id: string }; Returns: Json }
      gallery_feed: { Args: { _token: string }; Returns: Json }
      generate_login_code: { Args: never; Returns: string }
      hard_delete_post: { Args: { _post_id: string }; Returns: undefined }
      import_campaign: {
        Args: { _dry_run?: boolean; _event_id: string; _payload: Json }
        Returns: Json
      }
      is_admin: { Args: never; Returns: boolean }
      is_event_staff: { Args: { _event_id: string }; Returns: boolean }
      is_match_participant: { Args: { _match_id: string }; Returns: boolean }
      is_owner: { Args: never; Returns: boolean }
      is_staff_email_allowed: { Args: { _email: string }; Returns: boolean }
      my_faction_id: { Args: never; Returns: string }
      my_player_event_id: { Args: never; Returns: string }
      my_player_id: { Args: never; Returns: string }
      my_score_headroom: { Args: never; Returns: Json }
      my_staff_role: { Args: never; Returns: string }
      player_score_feed: { Args: never; Returns: Json }
      player_trackers: { Args: never; Returns: Json }
      preview_advance_turn: { Args: { _event_id: string }; Returns: Json }
      reject_objective_claim: {
        Args: { _claim_id: string; _note?: string }
        Returns: undefined
      }
      reject_tracker_request: {
        Args: { _note?: string; _request_id: string }
        Returns: undefined
      }
      remap_tracker_items: {
        Args: { _from: string[]; _to: string; _tracker_id: string }
        Returns: number
      }
      request_tracker_change: {
        Args: {
          _item_id: string
          _note?: string
          _requested_value: string
          _tracker_id: string
        }
        Returns: string
      }
      rescind_outcome: { Args: { _event_id: string }; Returns: Json }
      reset_tracker_items: {
        Args: { _state: string; _tracker_id: string }
        Returns: number
      }
      restart_event: {
        Args: { _name: string; _source_id: string }
        Returns: string
      }
      reveal_sealed: { Args: { _event_id: string }; Returns: Json }
      reveal_tracker_items: { Args: { _tracker_id: string }; Returns: number }
      save_tracker_states: {
        Args: { _renames?: Json; _states: Json; _tracker_id: string }
        Returns: Json
      }
      score_headroom: {
        Args: { _event_id: string; _player_id: string; _turn: number }
        Returns: Json
      }
      score_headroom_calc: {
        Args: {
          _event_id: string
          _faction_id: string
          _player_id: string
          _turn: number
        }
        Returns: Json
      }
      set_my_portrait: { Args: { _media_id: string }; Returns: undefined }
      set_tracker_item_state: {
        Args: {
          _held_by?: string
          _item_id: string
          _reason?: string
          _state: string
        }
        Returns: Json
      }
      staff_access_claim_owner: { Args: never; Returns: undefined }
      staff_access_list: { Args: never; Returns: Json }
      staff_access_remove: { Args: { _email: string }; Returns: undefined }
      staff_access_save: {
        Args: { _email: string; _role: string }
        Returns: undefined
      }
      staff_access_set_event: {
        Args: { _email: string; _event_id: string; _granted: boolean }
        Returns: undefined
      }
      staff_access_status: { Args: never; Returns: Json }
      staff_award_points: {
        Args: {
          _bypass?: boolean
          _event_id: string
          _faction_id: string
          _player_id: string
          _points: number
          _reason: string
          _release?: boolean
          _source_match_id?: string
          _visibility: string
        }
        Returns: Json
      }
      sweep_posts: { Args: { _event_id: string }; Returns: number }
      tracker_award: {
        Args: {
          _faction_id: string
          _reason: string
          _tracker: Database["public"]["Tables"]["trackers"]["Row"]
          _units: number
        }
        Returns: undefined
      }
      tracker_snapshot: { Args: { _event_id: string }; Returns: Json }
      tracker_visible_to_me: { Args: { _tracker_id: string }; Returns: boolean }
      undo_turn: { Args: { _event_id: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
