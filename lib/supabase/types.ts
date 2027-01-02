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
      account_rate_limit_events: {
        Row: {
          created_at: string
          id: string
          subject_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          subject_key: string
        }
        Update: {
          created_at?: string
          id?: string
          subject_key?: string
        }
        Relationships: []
      }
      achievements: {
        Row: {
          category: string
          coin_reward: number
          description: string
          icon_url: string | null
          id: string
          name: string
          phase: string
          share_to_feed: boolean
          slug: string
          sort_order: number
          xp_reward: number
        }
        ComputedFields: never
        Insert: {
          category: string
          coin_reward?: number
          description: string
          icon_url?: string | null
          id?: string
          name: string
          phase?: string
          share_to_feed?: boolean
          slug: string
          sort_order?: number
          xp_reward?: number
        }
        Update: {
          category?: string
          coin_reward?: number
          description?: string
          icon_url?: string | null
          id?: string
          name?: string
          phase?: string
          share_to_feed?: boolean
          slug?: string
          sort_order?: number
          xp_reward?: number
        }
        Relationships: []
      }
      admin_flags: {
        Row: {
          created_at: string
          flagged_by: string
          id: string
          player_id: string
          reason: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flagged_by: string
          id?: string
          player_id: string
          reason: string
          severity: string
        }
        Update: {
          created_at?: string
          flagged_by?: string
          id?: string
          player_id?: string
          reason?: string
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_flags_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_flags_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_recovery_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          target: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          target: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          target?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_recovery_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_events: {
        Row: {
          anon_id: string
          created_at: string
          id: string
          locale: string | null
          name: string
          path: string | null
          props: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anon_id: string
          created_at?: string
          id?: string
          locale?: string | null
          name: string
          path?: string | null
          props?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          anon_id?: string
          created_at?: string
          id?: string
          locale?: string | null
          name?: string
          path?: string | null
          props?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: []
      }
      api_idempotency_keys: {
        Row: {
          completed_at: string | null
          created_at: string
          key: string
          response: Json | null
          route: string
          status_code: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          key: string
          response?: Json | null
          route: string
          status_code?: number | null
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          key?: string
          response?: Json | null
          route?: string
          status_code?: number | null
          user_id?: string
        }
        Relationships: []
      }
      banned_identifiers: {
        Row: {
          created_at: string
          hash: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hash: string
          kind: string
        }
        Update: {
          created_at?: string
          hash?: string
          kind?: string
        }
        Relationships: []
      }
      best_play_nominations: {
        Row: {
          created_at: string
          id: string
          is_winner: boolean
          post_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_winner?: boolean
          post_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          is_winner?: boolean
          post_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "best_play_nominations_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      best_play_votes: {
        Row: {
          created_at: string
          id: string
          nomination_id: string
          player_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nomination_id: string
          player_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          nomination_id?: string
          player_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "best_play_votes_nomination_id_fkey"
            columns: ["nomination_id"]
            isOneToOne: false
            referencedRelation: "best_play_nominations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "best_play_votes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      buy_requests: {
        Row: {
          admin_note: string | null
          budget: number
          buyer_id: string
          category: string
          created_at: string
          description: string | null
          game_id: string | null
          id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          budget: number
          buyer_id: string
          category: string
          created_at?: string
          description?: string | null
          game_id?: string | null
          id?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          budget?: number
          buyer_id?: string
          category?: string
          created_at?: string
          description?: string | null
          game_id?: string | null
          id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buy_requests_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buy_requests_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          client_turn_id: string | null
          content: string
          created_at: string
          id: string
          player_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          client_turn_id?: string | null
          content: string
          created_at?: string
          id?: string
          player_id: string
          role: string
        }
        Update: {
          client_turn_id?: string | null
          content?: string
          created_at?: string
          id?: string
          player_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_rate_limit_events: {
        Row: {
          created_at: string
          id: string
          subject_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          subject_key: string
        }
        Update: {
          created_at?: string
          id?: string
          subject_key?: string
        }
        Relationships: []
      }
      chat_usage_daily: {
        Row: {
          alerted_at: string | null
          day: string
          scope: string
          turns: number
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          day: string
          scope: string
          turns?: number
        }
        Update: {
          alerted_at?: string | null
          day?: string
          scope?: string
          turns?: number
        }
        Relationships: []
      }
      client_error_logs: {
        Row: {
          created_at: string
          digest: string | null
          id: string
          locale: string | null
          message: string
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          digest?: string | null
          id?: string
          locale?: string | null
          message: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          digest?: string | null
          id?: string
          locale?: string | null
          message?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      community_challenges: {
        Row: {
          active: boolean
          challenge_type: string
          coin_reward: number
          description: string
          goal: number
          id: string
          slug: string
          title: string
          xp_reward: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          challenge_type: string
          coin_reward?: number
          description: string
          goal: number
          id?: string
          slug: string
          title: string
          xp_reward?: number
        }
        Update: {
          active?: boolean
          challenge_type?: string
          coin_reward?: number
          description?: string
          goal?: number
          id?: string
          slug?: string
          title?: string
          xp_reward?: number
        }
        Relationships: []
      }
      community_content_reports: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          post_id: string
          reason_code: string
          reason_note: string | null
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          id?: string
          post_id: string
          reason_code: string
          reason_note?: string | null
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          post_id?: string
          reason_code?: string
          reason_note?: string | null
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_content_reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "post_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_content_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_content_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_post_images: {
        Row: {
          created_at: string
          display_order: number
          id: string
          image_url: string
          post_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          image_url: string
          post_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_post_images_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      community_posts: {
        Row: {
          author_id: string | null
          boosted_until: string | null
          content: string
          created_at: string
          deleted_reason: string | null
          id: string
          image_url: string | null
          is_deleted: boolean
          is_pinned: boolean
          post_type: string
          reference_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          boosted_until?: string | null
          content: string
          created_at?: string
          deleted_reason?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_pinned?: boolean
          post_type?: string
          reference_id?: string | null
        }
        Update: {
          author_id?: string | null
          boosted_until?: string | null
          content?: string
          created_at?: string
          deleted_reason?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_pinned?: boolean
          post_type?: string
          reference_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_heartbeats: {
        Row: {
          job: string
          last_error: string | null
          last_ok_at: string | null
          last_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          job: string
          last_error?: string | null
          last_ok_at?: string | null
          last_status?: string | null
          updated_at?: string
        }
        Update: {
          job?: string
          last_error?: string | null
          last_ok_at?: string | null
          last_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      dm_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_message_edits: {
        Row: {
          body_before: string | null
          edited_at: string
          id: string
          image_url_before: string | null
          message_id: string
        }
        ComputedFields: never
        Insert: {
          body_before?: string | null
          edited_at?: string
          id?: string
          image_url_before?: string | null
          message_id: string
        }
        Update: {
          body_before?: string | null
          edited_at?: string
          id?: string
          image_url_before?: string | null
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_message_edits_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "dm_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_messages: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          body: string | null
          created_at: string
          deleted_at: string | null
          delivered_at: string | null
          edited_at: string | null
          forwarded: boolean
          id: string
          image_url: string | null
          read_at: string | null
          reply_to_id: string | null
          sender_id: string
          sticker_id: string | null
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          delivered_at?: string | null
          edited_at?: string | null
          forwarded?: boolean
          id?: string
          image_url?: string | null
          read_at?: string | null
          reply_to_id?: string | null
          sender_id: string
          sticker_id?: string | null
          thread_id: string
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          delivered_at?: string | null
          edited_at?: string | null
          forwarded?: boolean
          id?: string
          image_url?: string | null
          read_at?: string | null
          reply_to_id?: string | null
          sender_id?: string
          sticker_id?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "dm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "dm_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_muted_players: {
        Row: {
          muted_at: string
          muted_by: string | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          muted_at?: string
          muted_by?: string | null
          player_id: string
        }
        Update: {
          muted_at?: string
          muted_by?: string | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_muted_players_muted_by_fkey"
            columns: ["muted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_muted_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_reports: {
        Row: {
          created_at: string
          id: string
          message_id: string | null
          reason: string
          reported_id: string
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_id?: string | null
          reason: string
          reported_id: string
          reporter_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_id?: string | null
          reason?: string
          reported_id?: string
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "dm_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_reports_reported_id_fkey"
            columns: ["reported_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_reports_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "dm_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      dm_threads: {
        Row: {
          created_at: string
          created_by: string
          id: string
          last_message_at: string
          player_a: string
          player_b: string
          request_state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          last_message_at?: string
          player_a: string
          player_b: string
          request_state?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          last_message_at?: string
          player_a?: string
          player_b?: string
          request_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "dm_threads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_threads_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dm_threads_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fcm_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          last_active: string
          platform: string
          player_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_active?: string
          platform?: string
          player_id: string
          token: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_active?: string
          platform?: string
          player_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "fcm_tokens_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendly_match_results: {
        Row: {
          created_at: string
          friendly_match_id: string
          id: string
          score_challenger: number
          score_opponent: number
          screenshot_url: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          friendly_match_id: string
          id?: string
          score_challenger: number
          score_opponent: number
          screenshot_url: string
          submitted_by: string
        }
        Update: {
          created_at?: string
          friendly_match_id?: string
          id?: string
          score_challenger?: number
          score_opponent?: number
          screenshot_url?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendly_match_results_friendly_match_id_fkey"
            columns: ["friendly_match_id"]
            isOneToOne: false
            referencedRelation: "friendly_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendly_match_results_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendly_matches: {
        Row: {
          accepted_at: string | null
          admin_note: string | null
          challenger_id: string
          challenger_paid: boolean
          challenger_paystack_reference: string | null
          completed_at: string | null
          created_at: string
          expires_at: string | null
          game_code: string | null
          id: string
          opponent_id: string
          opponent_paid: boolean
          opponent_paystack_reference: string | null
          score_challenger: number | null
          score_opponent: number | null
          stake_amount: number | null
          stake_currency: string | null
          status: string
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          admin_note?: string | null
          challenger_id: string
          challenger_paid?: boolean
          challenger_paystack_reference?: string | null
          completed_at?: string | null
          created_at?: string
          expires_at?: string | null
          game_code?: string | null
          id?: string
          opponent_id: string
          opponent_paid?: boolean
          opponent_paystack_reference?: string | null
          score_challenger?: number | null
          score_opponent?: number | null
          stake_amount?: number | null
          stake_currency?: string | null
          status?: string
          winner_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          admin_note?: string | null
          challenger_id?: string
          challenger_paid?: boolean
          challenger_paystack_reference?: string | null
          completed_at?: string | null
          created_at?: string
          expires_at?: string | null
          game_code?: string | null
          id?: string
          opponent_id?: string
          opponent_paid?: boolean
          opponent_paystack_reference?: string | null
          score_challenger?: number | null
          score_opponent?: number | null
          stake_amount?: number | null
          stake_currency?: string | null
          status?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "friendly_matches_challenger_id_fkey"
            columns: ["challenger_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendly_matches_opponent_id_fkey"
            columns: ["opponent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendly_matches_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friendly_stake_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          match_id: string
          player_id: string
          reference: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          match_id: string
          player_id: string
          reference: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          match_id?: string
          player_id?: string
          reference?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendly_stake_payments_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "friendly_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendly_stake_payments_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      friends: {
        Row: {
          created_at: string
          id: string
          recipient_id: string
          requester_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          recipient_id: string
          requester_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          recipient_id?: string
          requester_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "friends_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friends_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_interest: {
        Row: {
          created_at: string
          game_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          game_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          game_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_interest_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_mode_formats: {
        Row: {
          active: boolean
          available: boolean
          entry_unit: string
          id: string
          mode_id: string
          name: string
          seq: number
          slug: string
          team_size: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          available?: boolean
          entry_unit: string
          id?: string
          mode_id: string
          name: string
          seq?: number
          slug: string
          team_size: number
        }
        Update: {
          active?: boolean
          available?: boolean
          entry_unit?: string
          id?: string
          mode_id?: string
          name?: string
          seq?: number
          slug?: string
          team_size?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_mode_formats_mode_id_fkey"
            columns: ["mode_id"]
            isOneToOne: false
            referencedRelation: "game_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      game_mode_maps: {
        Row: {
          active: boolean
          id: string
          mode_id: string
          name: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          mode_id: string
          name: string
          seq?: number
        }
        Update: {
          active?: boolean
          id?: string
          mode_id?: string
          name?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_mode_maps_mode_id_fkey"
            columns: ["mode_id"]
            isOneToOne: false
            referencedRelation: "game_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      game_mode_match_rules: {
        Row: {
          active: boolean
          id: string
          mode_id: string
          name: string
          seq: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          mode_id: string
          name: string
          seq?: number
          slug: string
        }
        Update: {
          active?: boolean
          id?: string
          mode_id?: string
          name?: string
          seq?: number
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_mode_match_rules_mode_id_fkey"
            columns: ["mode_id"]
            isOneToOne: false
            referencedRelation: "game_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      game_modes: {
        Row: {
          active: boolean
          competition_format: string
          created_at: string
          game_id: string
          id: string
          name: string
          seq: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          competition_format: string
          created_at?: string
          game_id: string
          id?: string
          name: string
          seq?: number
          slug: string
        }
        Update: {
          active?: boolean
          competition_format?: string
          created_at?: string
          game_id?: string
          id?: string
          name?: string
          seq?: number
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_modes_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_registration_fields: {
        Row: {
          active: boolean
          created_at: string
          field_key: string
          game_id: string
          id: string
          input_type: string
          label: string
          placeholder: string | null
          required: boolean
          seq: number
          show_on_bracket: boolean
          validation_message: string | null
          validation_pattern: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          field_key: string
          game_id: string
          id?: string
          input_type?: string
          label: string
          placeholder?: string | null
          required?: boolean
          seq?: number
          show_on_bracket?: boolean
          validation_message?: string | null
          validation_pattern?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          field_key?: string
          game_id?: string
          id?: string
          input_type?: string
          label?: string
          placeholder?: string | null
          required?: boolean
          seq?: number
          show_on_bracket?: boolean
          validation_message?: string | null
          validation_pattern?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "game_registration_fields_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          active: boolean
          category: string
          created_at: string
          default_points_config: Json | null
          icon_url: string | null
          id: string
          name: string
          slug: string
          supported_formats: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string
          created_at?: string
          default_points_config?: Json | null
          icon_url?: string | null
          id?: string
          name: string
          slug: string
          supported_formats?: string[]
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          default_points_config?: Json | null
          icon_url?: string | null
          id?: string
          name?: string
          slug?: string
          supported_formats?: string[]
        }
        Relationships: []
      }
      group_memberships: {
        Row: {
          draws: number
          goals_against: number
          goals_for: number
          group_id: string
          id: string
          losses: number
          player_id: string | null
          points: number
          team_id: string | null
          wins: number
        }
        ComputedFields: never
        Insert: {
          draws?: number
          goals_against?: number
          goals_for?: number
          group_id: string
          id?: string
          losses?: number
          player_id?: string | null
          points?: number
          team_id?: string | null
          wins?: number
        }
        Update: {
          draws?: number
          goals_against?: number
          goals_for?: number
          group_id?: string
          id?: string
          losses?: number
          player_id?: string | null
          points?: number
          team_id?: string | null
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "group_memberships_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_memberships_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_memberships_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          created_at: string
          id: string
          name: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      homepage_banners: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          id: string
          image_url: string
          link_url: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by: string
          id?: string
          image_url: string
          link_url: string
          title: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          id?: string
          image_url?: string
          link_url?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "homepage_banners_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_images: {
        Row: {
          created_at: string
          display_order: number
          id: string
          image_url: string
          listing_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          image_url: string
          listing_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string
          listing_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_images_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "marketplace_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      lobby_entrants: {
        Row: {
          entrant_id: string
          id: string
          lobby_id: string
        }
        ComputedFields: never
        Insert: {
          entrant_id: string
          id?: string
          lobby_id: string
        }
        Update: {
          entrant_id?: string
          id?: string
          lobby_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lobby_entrants_entrant_id_fkey"
            columns: ["entrant_id"]
            isOneToOne: false
            referencedRelation: "tournament_entrants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lobby_entrants_lobby_id_fkey"
            columns: ["lobby_id"]
            isOneToOne: false
            referencedRelation: "tournament_lobbies"
            referencedColumns: ["id"]
          },
        ]
      }
      lobby_results: {
        Row: {
          created_at: string
          entrant_id: string
          id: string
          kill_points: number
          kills: number
          lobby_id: string
          placement: number
          placement_points: number
          screenshot_url: string | null
          status: string
          submitted_by: string | null
          total_points: number | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entrant_id: string
          id?: string
          kill_points?: number
          kills?: number
          lobby_id: string
          placement: number
          placement_points?: number
          screenshot_url?: string | null
          status?: string
          submitted_by?: string | null
          total_points?: never
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          entrant_id?: string
          id?: string
          kill_points?: number
          kills?: number
          lobby_id?: string
          placement?: number
          placement_points?: number
          screenshot_url?: string | null
          status?: string
          submitted_by?: string | null
          total_points?: never
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lobby_results_entrant_id_fkey"
            columns: ["entrant_id"]
            isOneToOne: false
            referencedRelation: "tournament_entrants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lobby_results_lobby_id_fkey"
            columns: ["lobby_id"]
            isOneToOne: false
            referencedRelation: "tournament_lobbies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lobby_results_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lobby_results_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_tournament_payments: {
        Row: {
          actor_id: string
          amount: number
          channel: string
          created_at: string
          id: string
          note: string | null
          player_id: string
          reference: string
          registration_id: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount: number
          channel: string
          created_at?: string
          id?: string
          note?: string | null
          player_id: string
          reference: string
          registration_id: string
          tournament_id: string
        }
        Update: {
          actor_id?: string
          amount?: number
          channel?: string
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string
          reference?: string
          registration_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_tournament_payments_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "manual_tournament_payments_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_listings: {
        Row: {
          badge: string | null
          category: string
          created_at: string
          currency: string
          description: string | null
          game_id: string | null
          id: string
          original_price: number | null
          price: number
          seller_id: string
          status: string
          subtitle: string | null
          title: string
          updated_at: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          badge?: string | null
          category: string
          created_at?: string
          currency?: string
          description?: string | null
          game_id?: string | null
          id?: string
          original_price?: number | null
          price: number
          seller_id: string
          status?: string
          subtitle?: string | null
          title: string
          updated_at?: string
          view_count?: number
        }
        Update: {
          badge?: string | null
          category?: string
          created_at?: string
          currency?: string
          description?: string | null
          game_id?: string | null
          id?: string
          original_price?: number | null
          price?: number
          seller_id?: string
          status?: string
          subtitle?: string | null
          title?: string
          updated_at?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_listings_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_listings_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_orders: {
        Row: {
          amount: number
          buyer_id: string
          created_at: string
          id: string
          listing_id: string
          listing_title: string
          seller_id: string
          status: string
          updated_at: string
          zolarux_order_id: string
          zolarux_order_ref: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          buyer_id: string
          created_at?: string
          id?: string
          listing_id: string
          listing_title: string
          seller_id: string
          status?: string
          updated_at?: string
          zolarux_order_id: string
          zolarux_order_ref: string
        }
        Update: {
          amount?: number
          buyer_id?: string
          created_at?: string
          id?: string
          listing_id?: string
          listing_title?: string
          seller_id?: string
          status?: string
          updated_at?: string
          zolarux_order_id?: string
          zolarux_order_ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_orders_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_orders_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "marketplace_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_orders_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_agreed_time_log: {
        Row: {
          actor_id: string | null
          agreed_at: string | null
          created_at: string
          id: string
          match_id: string
          note: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          agreed_at?: string | null
          created_at?: string
          id?: string
          match_id: string
          note: string
        }
        Update: {
          actor_id?: string | null
          agreed_at?: string | null
          created_at?: string
          id?: string
          match_id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_agreed_time_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_agreed_time_log_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_check_ins: {
        Row: {
          checked_in_at: string
          id: string
          match_id: string
          player_id: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          id?: string
          match_id: string
          player_id: string
        }
        Update: {
          checked_in_at?: string
          id?: string
          match_id?: string
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_check_ins_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_check_ins_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_noshow_reports: {
        Row: {
          check_in_snapshot: NonNullable<Json>
          created_at: string
          id: string
          match_id: string
          reported_side: string
          reporter_id: string
          responded_at: string | null
          response_note: string | null
        }
        ComputedFields: never
        Insert: {
          check_in_snapshot?: NonNullable<Json>
          created_at?: string
          id?: string
          match_id: string
          reported_side: string
          reporter_id: string
          responded_at?: string | null
          response_note?: string | null
        }
        Update: {
          check_in_snapshot?: NonNullable<Json>
          created_at?: string
          id?: string
          match_id?: string
          reported_side?: string
          reporter_id?: string
          responded_at?: string | null
          response_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_noshow_reports_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_noshow_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_reports: {
        Row: {
          created_at: string
          id: string
          match_id: string
          note: string | null
          reason_code: string
          reported_id: string
          reporter_id: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          note?: string | null
          reason_code: string
          reported_id: string
          reporter_id: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          note?: string | null
          reason_code?: string
          reported_id?: string
          reporter_id?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_reports_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_reports_reported_id_fkey"
            columns: ["reported_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_results: {
        Row: {
          created_at: string
          id: string
          match_id: string
          recording_url: string | null
          score_a: number
          score_b: number
          screenshot_url: string | null
          status: string
          submitted_by: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          recording_url?: string | null
          score_a: number
          score_b: number
          screenshot_url?: string | null
          status?: string
          submitted_by: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          recording_url?: string | null
          score_a?: number
          score_b?: number
          screenshot_url?: string | null
          status?: string
          submitted_by?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_results_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_results_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_results_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_time_proposals: {
        Row: {
          created_at: string
          id: string
          match_id: string
          proposed_by: string
          proposer_side: string
          responded_at: string | null
          set_id: string
          slot_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          proposed_by: string
          proposer_side: string
          responded_at?: string | null
          set_id: string
          slot_at: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          proposed_by?: string
          proposer_side?: string
          responded_at?: string | null
          set_id?: string
          slot_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_time_proposals_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_time_proposals_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      match_types: {
        Row: {
          active: boolean
          available: boolean
          id: string
          name: string
          seq: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          available?: boolean
          id?: string
          name: string
          seq?: number
          slug: string
        }
        Update: {
          active?: boolean
          available?: boolean
          id?: string
          name?: string
          seq?: number
          slug?: string
        }
        Relationships: []
      }
      match_wagers: {
        Row: {
          bettor_id: string
          created_at: string
          id: string
          match_id: string
          payout_coins: number | null
          pick_player_id: string
          stake_coins: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bettor_id: string
          created_at?: string
          id?: string
          match_id: string
          payout_coins?: number | null
          pick_player_id: string
          stake_coins: number
          status?: string
          updated_at?: string
        }
        Update: {
          bettor_id?: string
          created_at?: string
          id?: string
          match_id?: string
          payout_coins?: number | null
          pick_player_id?: string
          stake_coins?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_wagers_bettor_id_fkey"
            columns: ["bettor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_wagers_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_wagers_pick_player_id_fkey"
            columns: ["pick_player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          admin_note: string | null
          agreed_at: string | null
          agreed_proposal_id: string | null
          auto_expired: boolean
          completed_at: string | null
          created_at: string
          disputed_at: string | null
          full_day_alert_sent_at: string | null
          group_id: string | null
          id: string
          is_full_day: boolean
          noshow_flagged_at: string | null
          play_by: string | null
          player_a_id: string | null
          player_b_id: string | null
          replay_url: string | null
          resolution: string | null
          round: string
          scheduled_at: string | null
          score_a: number | null
          score_b: number | null
          status: string
          team_a_id: string | null
          team_b_id: string | null
          tournament_id: string
          updated_at: string
          walkover_outcome: string | null
          walkover_proposed_at: string | null
          walkover_proposed_reason: string | null
          walkover_proposed_side: string | null
          youtube_stream_url: string | null
          match_window_end: string | null
        }
        ComputedFields: "match_window_end"
        Insert: {
          admin_note?: string | null
          agreed_at?: string | null
          agreed_proposal_id?: string | null
          auto_expired?: boolean
          completed_at?: string | null
          created_at?: string
          disputed_at?: string | null
          full_day_alert_sent_at?: string | null
          group_id?: string | null
          id?: string
          is_full_day?: boolean
          noshow_flagged_at?: string | null
          play_by?: string | null
          player_a_id?: string | null
          player_b_id?: string | null
          replay_url?: string | null
          resolution?: string | null
          round: string
          scheduled_at?: string | null
          score_a?: number | null
          score_b?: number | null
          status?: string
          team_a_id?: string | null
          team_b_id?: string | null
          tournament_id: string
          updated_at?: string
          walkover_outcome?: string | null
          walkover_proposed_at?: string | null
          walkover_proposed_reason?: string | null
          walkover_proposed_side?: string | null
          youtube_stream_url?: string | null
        }
        Update: {
          admin_note?: string | null
          agreed_at?: string | null
          agreed_proposal_id?: string | null
          auto_expired?: boolean
          completed_at?: string | null
          created_at?: string
          disputed_at?: string | null
          full_day_alert_sent_at?: string | null
          group_id?: string | null
          id?: string
          is_full_day?: boolean
          noshow_flagged_at?: string | null
          play_by?: string | null
          player_a_id?: string | null
          player_b_id?: string | null
          replay_url?: string | null
          resolution?: string | null
          round?: string
          scheduled_at?: string | null
          score_a?: number | null
          score_b?: number | null
          status?: string
          team_a_id?: string | null
          team_b_id?: string | null
          tournament_id?: string
          updated_at?: string
          walkover_outcome?: string | null
          walkover_proposed_at?: string | null
          walkover_proposed_reason?: string | null
          walkover_proposed_side?: string | null
          youtube_stream_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_agreed_proposal_id_fkey"
            columns: ["agreed_proposal_id"]
            isOneToOne: false
            referencedRelation: "match_time_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_a_id_fkey"
            columns: ["player_a_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_player_b_id_fkey"
            columns: ["player_b_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_team_a_id_fkey"
            columns: ["team_a_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_team_b_id_fkey"
            columns: ["team_b_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_mutes: {
        Row: {
          created_at: string
          id: string
          muted_until: string
          notification_type: string | null
          player_id: string
          post_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          muted_until: string
          notification_type?: string | null
          player_id: string
          post_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          muted_until?: string
          notification_type?: string | null
          player_id?: string
          post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_mutes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          channel: string
          created_at: string
          dedupe_key: string
          error: string | null
          id: string
          player_id: string
          provider_reference: string | null
          sent_at: string | null
          status: string
          template_name: string
          to_number: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          created_at?: string
          dedupe_key: string
          error?: string | null
          id?: string
          player_id: string
          provider_reference?: string | null
          sent_at?: string | null
          status: string
          template_name: string
          to_number?: string | null
          type: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          dedupe_key?: string
          error?: string | null
          id?: string
          player_id?: string
          provider_reference?: string | null
          sent_at?: string | null
          status?: string
          template_name?: string
          to_number?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      opponent_ratings: {
        Row: {
          created_at: string
          id: string
          match_id: string
          rated_id: string
          rater_id: string
          stars: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          rated_id: string
          rater_id: string
          stars: number
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          rated_id?: string
          rater_id?: string
          stars?: number
        }
        Relationships: [
          {
            foreignKeyName: "opponent_ratings_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opponent_ratings_rated_id_fkey"
            columns: ["rated_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opponent_ratings_rater_id_fkey"
            columns: ["rater_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_verifications: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          phone: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_verifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_coin_reserve: {
        Row: {
          coins: number
          created_at: string
          id: string
          match_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          coins: number
          created_at?: string
          id?: string
          match_id?: string | null
          source?: string
        }
        Update: {
          coins?: number
          created_at?: string
          id?: string
          match_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_coin_reserve_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_achievements: {
        Row: {
          achievement_id: string
          id: string
          player_id: string
          reward_lease_until: string | null
          rewards_granted_at: string | null
          unlocked_at: string
        }
        ComputedFields: never
        Insert: {
          achievement_id: string
          id?: string
          player_id: string
          reward_lease_until?: string | null
          rewards_granted_at?: string | null
          unlocked_at?: string
        }
        Update: {
          achievement_id?: string
          id?: string
          player_id?: string
          reward_lease_until?: string | null
          rewards_granted_at?: string | null
          unlocked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_achievements_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_challenge_progress: {
        Row: {
          challenge_id: string
          completed: boolean
          id: string
          player_id: string
          progress: number
          rewarded_at: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          challenge_id: string
          completed?: boolean
          id?: string
          player_id: string
          progress?: number
          rewarded_at?: string | null
          week_start: string
        }
        Update: {
          challenge_id?: string
          completed?: boolean
          id?: string
          player_id?: string
          progress?: number
          rewarded_at?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_challenge_progress_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "community_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_challenge_progress_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_kyc: {
        Row: {
          kyc_failure_reason: string | null
          kyc_status: string
          payout_account_name: string | null
          payout_account_number: string | null
          payout_bank_code: string | null
          payout_bank_name: string | null
          paystack_customer_code: string | null
          paystack_recipient_code: string | null
          player_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          kyc_failure_reason?: string | null
          kyc_status?: string
          payout_account_name?: string | null
          payout_account_number?: string | null
          payout_bank_code?: string | null
          payout_bank_name?: string | null
          paystack_customer_code?: string | null
          paystack_recipient_code?: string | null
          player_id: string
          updated_at?: string
        }
        Update: {
          kyc_failure_reason?: string | null
          kyc_status?: string
          payout_account_name?: string | null
          payout_account_number?: string | null
          payout_bank_code?: string | null
          payout_bank_name?: string | null
          paystack_customer_code?: string | null
          paystack_recipient_code?: string | null
          player_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_kyc_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          link: string | null
          player_id: string
          read: boolean
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          link?: string | null
          player_id: string
          read?: boolean
          title: string
          type: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          link?: string | null
          player_id?: string
          read?: boolean
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_notifications_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_rank_snapshots: {
        Row: {
          captured_on: string
          created_at: string
          game_id: string | null
          id: string
          metric_value: number
          player_id: string
          rank: number
          scope_key: string | null
        }
        ComputedFields: never
        Insert: {
          captured_on: string
          created_at?: string
          game_id?: string | null
          id?: string
          metric_value: number
          player_id: string
          rank: number
          scope_key?: never
        }
        Update: {
          captured_on?: string
          created_at?: string
          game_id?: string | null
          id?: string
          metric_value?: number
          player_id?: string
          rank?: number
          scope_key?: never
        }
        Relationships: [
          {
            foreignKeyName: "player_rank_snapshots_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_rank_snapshots_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_statuses: {
        Row: {
          caption: string | null
          created_at: string
          expires_at: string
          id: string
          image_url: string | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          image_url?: string | null
          player_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          image_url?: string | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_statuses_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      player_store_items: {
        Row: {
          equipped: boolean
          id: string
          item_id: string
          player_id: string
          purchased_at: string
        }
        ComputedFields: never
        Insert: {
          equipped?: boolean
          id?: string
          item_id: string
          player_id: string
          purchased_at?: string
        }
        Update: {
          equipped?: boolean
          id?: string
          item_id?: string
          player_id?: string
          purchased_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_store_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_store_items_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          is_deleted: boolean
          post_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          post_id: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reactions: {
        Row: {
          created_at: string
          id: string
          player_id: string
          post_id: string
          reaction: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          post_id: string
          reaction: string
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          post_id?: string
          reaction?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reactions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          consent_whatsapp_updates: boolean
          country: string | null
          created_at: string
          deleted_at: string | null
          deletion_requested_at: string | null
          display_name: string | null
          equipped_avatar_border: string | null
          equipped_bubble_skin: string | null
          goals_conceded: number
          goals_scored: number
          id: string
          kyc_verified: boolean
          last_login_date: string | null
          locale: string
          login_streak: number
          losses: number
          membership_tier: string
          notification_prefs: NonNullable<Json>
          phone: string | null
          phone_verified_at: string | null
          profile_completed_at: string | null
          referred_by: string | null
          sentinel_tier: string | null
          sx_score: number
          total_matches: number
          total_titles: number
          updated_at: string
          username: string | null
          username_changed_at: string | null
          whatsapp_number: string | null
          wins: number
          xp: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          consent_whatsapp_updates?: boolean
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deletion_requested_at?: string | null
          display_name?: string | null
          equipped_avatar_border?: string | null
          equipped_bubble_skin?: string | null
          goals_conceded?: number
          goals_scored?: number
          id: string
          kyc_verified?: boolean
          last_login_date?: string | null
          locale?: string
          login_streak?: number
          losses?: number
          membership_tier?: string
          notification_prefs?: NonNullable<Json>
          phone?: string | null
          phone_verified_at?: string | null
          profile_completed_at?: string | null
          referred_by?: string | null
          sentinel_tier?: never
          sx_score?: number
          total_matches?: number
          total_titles?: number
          updated_at?: string
          username?: string | null
          username_changed_at?: string | null
          whatsapp_number?: string | null
          wins?: number
          xp?: number
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          consent_whatsapp_updates?: boolean
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          deletion_requested_at?: string | null
          display_name?: string | null
          equipped_avatar_border?: string | null
          equipped_bubble_skin?: string | null
          goals_conceded?: number
          goals_scored?: number
          id?: string
          kyc_verified?: boolean
          last_login_date?: string | null
          locale?: string
          login_streak?: number
          losses?: number
          membership_tier?: string
          notification_prefs?: NonNullable<Json>
          phone?: string | null
          phone_verified_at?: string | null
          profile_completed_at?: string | null
          referred_by?: string | null
          sentinel_tier?: never
          sx_score?: number
          total_matches?: number
          total_titles?: number
          updated_at?: string
          username?: string | null
          username_changed_at?: string | null
          whatsapp_number?: string | null
          wins?: number
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "profiles_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          coins_awarded: number | null
          converted_at: string | null
          created_at: string
          id: string
          referred_id: string
          referrer_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          coins_awarded?: number | null
          converted_at?: string | null
          created_at?: string
          id?: string
          referred_id: string
          referrer_id: string
          status?: string
        }
        Update: {
          coins_awarded?: number | null
          converted_at?: string | null
          created_at?: string
          id?: string
          referred_id?: string
          referrer_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_referred_id_fkey"
            columns: ["referred_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      retired_usernames: {
        Row: {
          retired_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          retired_at?: string
          username: string
        }
        Update: {
          retired_at?: string
          username?: string
        }
        Relationships: []
      }
      season_noshow_penalties: {
        Row: {
          created_at: string
          id: string
          match_id: string
          player_id: string
          points: number
          season_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          player_id: string
          points?: number
          season_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          player_id?: string
          points?: number
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_noshow_penalties_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_noshow_penalties_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_noshow_penalties_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      season_ranking_points: {
        Row: {
          awarded_at: string
          id: string
          placement: number | null
          player_id: string
          points: number
          season_id: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          awarded_at?: string
          id?: string
          placement?: number | null
          player_id: string
          points?: number
          season_id: string
          tournament_id: string
        }
        Update: {
          awarded_at?: string
          id?: string
          placement?: number | null
          player_id?: string
          points?: number
          season_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_ranking_points_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_ranking_points_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_ranking_points_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_ranking_points_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "season_ranking_points_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "season_ranking_points_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "season_ranking_points_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          end_date: string
          id: string
          name: string
          slug: string
          start_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          name: string
          slug: string
          start_date: string
          status?: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          name?: string
          slug?: string
          start_date?: string
          status?: string
        }
        Relationships: []
      }
      squad_members: {
        Row: {
          id: string
          joined_at: string
          player_id: string
          registration_id: string | null
          role: string
          squad_id: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          player_id: string
          registration_id?: string | null
          role?: string
          squad_id: string
          tournament_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          player_id?: string
          registration_id?: string | null
          role?: string
          squad_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "squad_members_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_members_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_members_squad_fk"
            columns: ["squad_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "squad_members_squad_id_fkey"
            columns: ["squad_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
        ]
      }
      squads: {
        Row: {
          captain_id: string
          created_at: string
          id: string
          invite_code: string
          name: string
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          captain_id: string
          created_at?: string
          id?: string
          invite_code: string
          name: string
          status?: string
          tournament_id: string
        }
        Update: {
          captain_id?: string
          created_at?: string
          id?: string
          invite_code?: string
          name?: string
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "squads_captain_id_fkey"
            columns: ["captain_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squads_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squads_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "squads_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "squads_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "squads_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      status_views: {
        Row: {
          id: string
          status_id: string
          viewed_at: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          status_id: string
          viewed_at?: string
          viewer_id: string
        }
        Update: {
          id?: string
          status_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "status_views_status_id_fkey"
            columns: ["status_id"]
            isOneToOne: false
            referencedRelation: "player_statuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      store_items: {
        Row: {
          active: boolean
          category: string
          created_at: string
          description: string | null
          id: string
          name: string
          preview_url: string | null
          price_coins: number
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          preview_url?: string | null
          price_coins: number
          slug: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          preview_url?: string | null
          price_coins?: number
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      sx_coin_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          description: string | null
          id: string
          player_id: string
          reference_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          description?: string | null
          id?: string
          player_id: string
          reference_id?: string | null
          source: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string | null
          id?: string
          player_id?: string
          reference_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "sx_coin_transactions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sx_coins: {
        Row: {
          balance: number
          player_id: string
          total_earned: number
          total_spent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          player_id: string
          total_earned?: number
          total_spent?: number
          updated_at?: string
        }
        Update: {
          balance?: number
          player_id?: string
          total_earned?: number
          total_spent?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sx_coins_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sx_score_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          match_id: string | null
          note: string | null
          player_id: string
          points_delta: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          match_id?: string | null
          note?: string | null
          player_id: string
          points_delta: number
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          match_id?: string | null
          note?: string | null
          player_id?: string
          points_delta?: number
        }
        Relationships: [
          {
            foreignKeyName: "sentinel_score_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sentinel_score_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_entrants: {
        Row: {
          created_at: string
          display_name: string
          id: string
          kind: string
          player_id: string | null
          squad_id: string | null
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          kind: string
          player_id?: string | null
          squad_id?: string | null
          status?: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          kind?: string
          player_id?: string | null
          squad_id?: string | null
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_entrants_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_entrants_squad_id_fkey"
            columns: ["squad_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_fee_waivers: {
        Row: {
          granted_at: string
          granted_by: string
          id: string
          player_id: string
          reason: string | null
          redeemed_at: string | null
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by: string
          id?: string
          player_id: string
          reason?: string | null
          redeemed_at?: string | null
          tournament_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string
          id?: string
          player_id?: string
          reason?: string | null
          redeemed_at?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_fee_waivers_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_fee_waivers_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_invitations: {
        Row: {
          expires_at: string
          id: string
          invited_at: string
          player_id: string
          rank_at_invite: number
          responded_at: string | null
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          id?: string
          invited_at?: string
          player_id: string
          rank_at_invite: number
          responded_at?: string | null
          status?: string
          tournament_id: string
        }
        Update: {
          expires_at?: string
          id?: string
          invited_at?: string
          player_id?: string
          rank_at_invite?: number
          responded_at?: string | null
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_invitations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_invitations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_lobbies: {
        Row: {
          created_at: string
          id: string
          label: string
          map_id: string | null
          room_id: string | null
          room_password: string | null
          round_no: number
          scheduled_at: string | null
          stage_id: string
          status: string
          youtube_stream_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          map_id?: string | null
          room_id?: string | null
          room_password?: string | null
          round_no: number
          scheduled_at?: string | null
          stage_id: string
          status?: string
          youtube_stream_url?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          map_id?: string | null
          room_id?: string | null
          room_password?: string | null
          round_no?: number
          scheduled_at?: string | null
          stage_id?: string
          status?: string
          youtube_stream_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournament_lobbies_map_id_fkey"
            columns: ["map_id"]
            isOneToOne: false
            referencedRelation: "game_mode_maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_lobbies_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tournament_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_payment_attempts: {
        Row: {
          created_at: string
          credited_at: string | null
          id: string
          paystack_reference: string
          registration_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credited_at?: string | null
          id?: string
          paystack_reference: string
          registration_id: string
        }
        Update: {
          created_at?: string
          credited_at?: string | null
          id?: string
          paystack_reference?: string
          registration_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_payment_attempts_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_promo_steps: {
        Row: {
          done_at: string | null
          done_by: string | null
          due_at: string
          id: string
          note: string | null
          step_key: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          done_at?: string | null
          done_by?: string | null
          due_at: string
          id?: string
          note?: string | null
          step_key: string
          tournament_id: string
        }
        Update: {
          done_at?: string | null
          done_by?: string | null
          due_at?: string
          id?: string
          note?: string | null
          step_key?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_promo_steps_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_promo_steps_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_promo_steps_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_promo_steps_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_promo_steps_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_promo_steps_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_registrations: {
        Row: {
          coin_discount_naira: number
          coins_used: number
          confirm_note: string | null
          confirm_requested_at: string | null
          confirmed_at: string | null
          disqualification_note: string | null
          disqualified_at: string | null
          entrant_id: string | null
          fee_paid_naira: number | null
          fee_waived: boolean
          id: string
          joining_squad_id: string | null
          offer_expires_at: string | null
          offered_at: string | null
          paid_attempt_id: string | null
          payment_source: string | null
          payment_status: string
          paystack_reference: string | null
          player_id: string
          reg_display_name: string | null
          reg_whatsapp: string | null
          registered_at: string
          registration_details: NonNullable<Json>
          release_reason: string | null
          replaces_registration_id: string | null
          side: string | null
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          coin_discount_naira?: number
          coins_used?: number
          confirm_note?: string | null
          confirm_requested_at?: string | null
          confirmed_at?: string | null
          disqualification_note?: string | null
          disqualified_at?: string | null
          entrant_id?: string | null
          fee_paid_naira?: number | null
          fee_waived?: boolean
          id?: string
          joining_squad_id?: string | null
          offer_expires_at?: string | null
          offered_at?: string | null
          paid_attempt_id?: string | null
          payment_source?: string | null
          payment_status?: string
          paystack_reference?: string | null
          player_id: string
          reg_display_name?: string | null
          reg_whatsapp?: string | null
          registered_at?: string
          registration_details?: NonNullable<Json>
          release_reason?: string | null
          replaces_registration_id?: string | null
          side?: string | null
          status?: string
          tournament_id: string
        }
        Update: {
          coin_discount_naira?: number
          coins_used?: number
          confirm_note?: string | null
          confirm_requested_at?: string | null
          confirmed_at?: string | null
          disqualification_note?: string | null
          disqualified_at?: string | null
          entrant_id?: string | null
          fee_paid_naira?: number | null
          fee_waived?: boolean
          id?: string
          joining_squad_id?: string | null
          offer_expires_at?: string | null
          offered_at?: string | null
          paid_attempt_id?: string | null
          payment_source?: string | null
          payment_status?: string
          paystack_reference?: string | null
          player_id?: string
          reg_display_name?: string | null
          reg_whatsapp?: string | null
          registered_at?: string
          registration_details?: NonNullable<Json>
          release_reason?: string | null
          replaces_registration_id?: string | null
          side?: string | null
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_registrations_entrant_id_fkey"
            columns: ["entrant_id"]
            isOneToOne: false
            referencedRelation: "tournament_entrants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_joining_squad_id_fkey"
            columns: ["joining_squad_id"]
            isOneToOne: false
            referencedRelation: "squads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_paid_attempt_fkey"
            columns: ["paid_attempt_id"]
            isOneToOne: false
            referencedRelation: "tournament_payment_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_replaces_registration_id_fkey"
            columns: ["replaces_registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_stages: {
        Row: {
          advance_count: number
          created_at: string
          id: string
          lobby_size: number
          name: string
          points_config: NonNullable<Json>
          rounds_count: number
          seq: number
          status: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          advance_count: number
          created_at?: string
          id?: string
          lobby_size: number
          name: string
          points_config: NonNullable<Json>
          rounds_count: number
          seq: number
          status?: string
          tournament_id: string
        }
        Update: {
          advance_count?: number
          created_at?: string
          id?: string
          lobby_size?: number
          name?: string
          points_config?: NonNullable<Json>
          rounds_count?: number
          seq?: number
          status?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_cadence"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_fill"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_cup_running"
            referencedColumns: ["tournament_id"]
          },
          {
            foreignKeyName: "tournament_stages_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "v_real_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_templates: {
        Row: {
          archived_at: string | null
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          game_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          config: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          game_id: string
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          game_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_templates_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          accepts_coins: boolean
          banner_url: string | null
          card_image_url: string | null
          competition_format: string
          created_at: string
          data_support_text: string | null
          data_support_whatsapp: string | null
          default_map_id: string | null
          description: string | null
          entry_unit: string
          format: string
          format_id: string | null
          game_id: string
          id: string
          invitation_only: boolean
          is_test: boolean
          manual_knockout_pairing: boolean
          match_rule_id: string | null
          match_type_id: string | null
          max_players: number | null
          mode_id: string | null
          prize_pool: number
          prize_second: number | null
          prize_third: number | null
          registration_end: string | null
          registration_fee: number
          registration_start: string | null
          requires_confirmation: boolean
          round_gap_days: number
          round_start_date: string | null
          rules: string | null
          season_id: string | null
          side_a_name: string | null
          side_b_name: string | null
          slug: string
          sponsor_amount: number
          sponsor_name: string | null
          squad_size: number | null
          status: string
          third_place_prize_credited: boolean
          title: string
          tournament_end: string | null
          tournament_start: string | null
          tournament_type: string
          updated_at: string
          use_agreed_time: boolean
        }
        ComputedFields: never
        Insert: {
          accepts_coins?: boolean
          banner_url?: string | null
          card_image_url?: string | null
          competition_format?: string
          created_at?: string
          data_support_text?: string | null
          data_support_whatsapp?: string | null
          default_map_id?: string | null
          description?: string | null
          entry_unit?: string
          format?: string
          format_id?: string | null
          game_id: string
          id?: string
          invitation_only?: boolean
          is_test?: boolean
          manual_knockout_pairing?: boolean
          match_rule_id?: string | null
          match_type_id?: string | null
          max_players?: number | null
          mode_id?: string | null
          prize_pool?: number
          prize_second?: number | null
          prize_third?: number | null
          registration_end?: string | null
          registration_fee?: number
          registration_start?: string | null
          requires_confirmation?: boolean
          round_gap_days?: number
          round_start_date?: string | null
          rules?: string | null
          season_id?: string | null
          side_a_name?: string | null
          side_b_name?: string | null
          slug: string
          sponsor_amount?: number
          sponsor_name?: string | null
          squad_size?: number | null
          status?: string
          third_place_prize_credited?: boolean
          title: string
          tournament_end?: string | null
          tournament_start?: string | null
          tournament_type?: string
          updated_at?: string
          use_agreed_time?: boolean
        }
        Update: {
          accepts_coins?: boolean
          banner_url?: string | null
          card_image_url?: string | null
          competition_format?: string
          created_at?: string
          data_support_text?: string | null
          data_support_whatsapp?: string | null
          default_map_id?: string | null
          description?: string | null
          entry_unit?: string
          format?: string
          format_id?: string | null
          game_id?: string
          id?: string
          invitation_only?: boolean
          is_test?: boolean
          manual_knockout_pairing?: boolean
          match_rule_id?: string | null
          match_type_id?: string | null
          max_players?: number | null
          mode_id?: string | null
          prize_pool?: number
          prize_second?: number | null
          prize_third?: number | null
          registration_end?: string | null
          registration_fee?: number
          registration_start?: string | null
          requires_confirmation?: boolean
          round_gap_days?: number
          round_start_date?: string | null
          rules?: string | null
          season_id?: string | null
          side_a_name?: string | null
          side_b_name?: string | null
          slug?: string
          sponsor_amount?: number
          sponsor_name?: string | null
          squad_size?: number | null
          status?: string
          third_place_prize_credited?: boolean
          title?: string
          tournament_end?: string | null
          tournament_start?: string | null
          tournament_type?: string
          updated_at?: string
          use_agreed_time?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tournaments_default_map_id_fkey"
            columns: ["default_map_id"]
            isOneToOne: false
            referencedRelation: "game_mode_maps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_format_id_fkey"
            columns: ["format_id"]
            isOneToOne: false
            referencedRelation: "game_mode_formats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_match_rule_id_fkey"
            columns: ["match_rule_id"]
            isOneToOne: false
            referencedRelation: "game_mode_match_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_match_type_id_fkey"
            columns: ["match_type_id"]
            isOneToOne: false
            referencedRelation: "match_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_mode_id_fkey"
            columns: ["mode_id"]
            isOneToOne: false
            referencedRelation: "game_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournaments_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_videos: {
        Row: {
          active: boolean
          category: string
          created_by: string
          description: string | null
          id: string
          published_at: string
          thumbnail_url: string | null
          title: string
          youtube_url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          created_by: string
          description?: string | null
          id?: string
          published_at?: string
          thumbnail_url?: string | null
          title: string
          youtube_url: string
        }
        Update: {
          active?: boolean
          category?: string
          created_by?: string
          description?: string | null
          id?: string
          published_at?: string
          thumbnail_url?: string | null
          title?: string
          youtube_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_videos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: string
          user_id: string
        }
        Update: {
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_deposits: {
        Row: {
          amount: number
          created_at: string
          fee: number
          id: string
          paystack_reference: string
          player_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          fee: number
          id?: string
          paystack_reference: string
          player_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          fee?: number
          id?: string
          paystack_reference?: string
          player_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_deposits_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          id: string
          note: string | null
          player_id: string
          reference_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          id?: string
          note?: string | null
          player_id: string
          reference_id?: string | null
          type: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string
          reference_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance: number
          player_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          player_id: string
          updated_at?: string
        }
        Update: {
          balance?: number
          player_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      withdrawal_requests: {
        Row: {
          account_name: string
          account_number: string
          admin_note: string | null
          amount: number
          bank_name: string
          id: string
          player_id: string
          requested_at: string
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          admin_note?: string | null
          amount: number
          bank_name: string
          id?: string
          player_id: string
          requested_at?: string
          resolved_at?: string | null
          status?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          admin_note?: string | null
          amount?: number
          bank_name?: string
          id?: string
          player_id?: string
          requested_at?: string
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      xp_events: {
        Row: {
          created_at: string
          id: string
          player_id: string
          reference_id: string | null
          source: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          reference_id?: string | null
          source: string
          xp: number
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          reference_id?: string | null
          source?: string
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "xp_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_cup_cadence: {
        Row: {
          days_since_previous: number | null
          days_since_start: number | null
          title: string | null
          tournament_id: string | null
          tournament_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_cup_fill: {
        Row: {
          entrants: number | null
          fill_pct: number | null
          max_players: number | null
          returning_entrants: number | null
          returning_pct: number | null
          slug: string | null
          title: string | null
          tournament_id: string | null
          tournament_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_cup_running: {
        Row: {
          asked: number | null
          confirmed_pct: number | null
          fixtures: number | null
          hours_to_resolve: number | null
          noshow_pct: number | null
          offers: number | null
          overrun_days: number | null
          played_in_time_pct: number | null
          proposals_confirmed: number | null
          proposals_overridden: number | null
          refilled: number | null
          released: number | null
          title: string | null
          tournament_id: string | null
          tournament_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_fixture_agreement_weekly: {
        Row: {
          accepted_sets: number | null
          agreed: number | null
          agreed_pct: number | null
          checkin_in_window_pct: number | null
          fixtures: number | null
          median_hours_to_agree: number | null
          noshow_agreed_pct: number | null
          noshow_unagreed_pct: number | null
          suggestion_sets: number | null
          week_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_payout_sla: {
        Row: {
          median_hours: number | null
          p90_hours: number | null
          pct_within_24h: number | null
          requests: number | null
          resolved: number | null
          week_start: string | null
          within_24h: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_profile_completion_gap: {
        Row: {
          dormant: number | null
          recent: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_real_tournaments: {
        Row: {
          game_id: string | null
          id: string | null
          max_players: number | null
          slug: string | null
          status: string | null
          title: string | null
          tournament_start: string | null
        }
        ComputedFields: never
        Insert: {
          game_id?: string | null
          id?: string | null
          max_players?: number | null
          slug?: string | null
          status?: string | null
          title?: string | null
          tournament_start?: string | null
        }
        Update: {
          game_id?: string | null
          id?: string | null
          max_players?: number | null
          slug?: string | null
          status?: string | null
          title?: string | null
          tournament_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournaments_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      v_repeat_play: {
        Row: {
          cups_entered: number | null
          players: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_signup_funnel_weekly: {
        Row: {
          confirmed: number | null
          entered_within_7d: number | null
          profile_completed: number | null
          signup_starts: number | null
          week_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_user_totals: {
        Row: {
          active_7d: number | null
          confirmed: number | null
          entered_any: number | null
          profile_completed: number | null
          registered: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_weekly_active_players: {
        Row: {
          entered_active: number | null
          playing_active: number | null
          week_start: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accept_invitation_registration: {
        Args: { p_invitation: string; p_player: string }
        Returns: Json
      }
      accept_waitlist_offer: {
        Args: { p_actor: string; p_reg: string }
        Returns: Json
      }
      analytics_auth_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email_confirmed_at: string
          id: string
          last_sign_in_at: string
        }[]
      }
      anonymise_account: { Args: { p_id: string }; Returns: undefined }
      chat_budget_hit: {
        Args: { p_alert_pct: number; p_ceiling: number; p_scope: string }
        Returns: {
          allowed: boolean
          crossed_alert: boolean
        }[]
      }
      chat_rate_limit_hit: {
        Args: {
          p_limit_long: number
          p_limit_short: number
          p_subject: string
          p_window_long: number
          p_window_short: number
        }
        Returns: {
          allowed: boolean
          retry_after_seconds: number
        }[]
      }
      coin_apply: {
        Args: {
          p_clamp: boolean
          p_delta: number
          p_description: string | null
          p_player: string
          p_reference: string | null
          p_source: string
        }
        Returns: number | null
      }
      complete_profile_onboarding: {
        Args: {
          p_consent: boolean
          p_country: string
          p_game_ids: string[]
          p_user_id: string
          p_whatsapp: string
        }
        Returns: undefined
      }
      confirm_registration: {
        Args: { p_actor: string; p_note?: string; p_reg: string }
        Returns: Json
      }
      dm_can_message: {
        Args: { p_sender: string; p_thread: string }
        Returns: boolean
      }
      dm_is_exempt: {
        Args: { p_other: string; p_sender: string }
        Returns: boolean
      }
      dm_pending_message_cap: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dm_typing_topic_allowed: {
        Args: { p_topic: string; p_user: string }
        Returns: boolean
      }
      expire_match_time_proposals: {
        Args: { p_match: string }
        Returns: undefined
      }
      expire_unconfirmed_signups: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      friendly_apply_paid_stake: {
        Args: { p_reference: string }
        Returns: Json
      }
      friendly_cancel: {
        Args: { p_match: string; p_player: string }
        Returns: Json
      }
      friendly_close: {
        Args: { p_actor: string; p_match: string; p_status: string }
        Returns: Json
      }
      friendly_expire_due: { Args: Record<PropertyKey, never>; Returns: number }
      friendly_pay_coin_stake: {
        Args: { p_match: string; p_player: string }
        Returns: Json
      }
      friendly_start_naira_stake: {
        Args: { p_match: string; p_player: string; p_reference: string }
        Returns: Json
      }
      increment_listing_view: {
        Args: { p_listing_id: string }
        Returns: undefined
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      jsonb_merge_notification_prefs: {
        Args: { p_id: string; p_key: string; p_patch: Json }
        Returns: undefined
      }
      match_actor_side: {
        Args: {
          p_actor: string
          p_match: Omit<
            Database["public"]["Tables"]["matches"]["Row"],
            Database["public"]["Tables"]["matches"]["ComputedFields"]
          >
        }
        Returns: string
      }
      match_window_end: {
        Args: {
          p_match: Omit<
            Database["public"]["Tables"]["matches"]["Row"],
            Database["public"]["Tables"]["matches"]["ComputedFields"]
          >
        }
        Returns: string
      }
      offer_waitlist_spot: { Args: { p_tournament: string }; Returns: Json }
      pay_invitation_from_wallet: {
        Args: { p_invitation: string; p_player: string }
        Returns: Json
      }
      player_rank: { Args: { uname: string }; Returns: number }
      propose_match_times: {
        Args: { p_actor: string; p_match: string; p_slots: string[] }
        Returns: Json
      }
      prune_analytics_events: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_manual_invitation_payment: {
        Args: {
          p_actor: string
          p_amount: number
          p_channel: string
          p_note?: string | null
          p_player: string
          p_reference: string
          p_tournament: string
        }
        Returns: Json
      }
      release_unconfirmed_registration: {
        Args: { p_reason?: string; p_reg: string }
        Returns: Json
      }
      respond_match_time: {
        Args: {
          p_action: string
          p_actor: string
          p_match: string
          p_proposal: string
        }
        Returns: Json
      }
      settle_invitation_paystack: {
        Args: { p_amount_kobo: number; p_reference: string }
        Returns: Json
      }
      staff_set_agreed_at: {
        Args: { p_actor: string; p_at: string; p_match: string; p_note: string }
        Returns: Json
      }
      start_invitation_payment_attempt: {
        Args: { p_invitation: string; p_player: string; p_reference: string }
        Returns: Json
      }
      store_equip: {
        Args: { p_equipped: boolean; p_item: string; p_player: string }
        Returns: Json
      }
      store_purchase: {
        Args: { p_item: string; p_player: string }
        Returns: Json
      }
      sync_equipped_avatar_border: {
        Args: { target: string }
        Returns: undefined
      }
      sync_equipped_bubble_skin: {
        Args: { target: string }
        Returns: undefined
      }
      wallet_apply: {
        Args: {
          p_category: string
          p_delta: number
          p_note: string | null
          p_player: string
          p_reference: string | null
          p_type: string
        }
        Returns: number | null
      }
      wallet_request_withdrawal: {
        Args: {
          p_account_name: string
          p_account_number: string
          p_amount: number
          p_bank_name: string
          p_category: string
          p_player: string
        }
        Returns: Json
      }
      withdraw_match_times: {
        Args: { p_actor: string; p_match: string }
        Returns: Json
      }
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
