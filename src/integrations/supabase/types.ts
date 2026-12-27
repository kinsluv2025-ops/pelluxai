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
      admin_audit_logs: {
        Row: {
          action: string
          admin_user_id: string
          created_at: string
          id: string
          metadata: Json | null
          target_id: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_user_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          admin_user_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      api_usage: {
        Row: {
          created_at: string
          id: string
          input_tokens: number | null
          model: string | null
          operation: string | null
          output_tokens: number | null
          provider: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          operation?: string | null
          output_tokens?: number | null
          provider?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          operation?: string | null
          output_tokens?: number | null
          provider?: string | null
          user_id?: string
        }
        Relationships: []
      }
      app_cron_jobs: {
        Row: {
          active: boolean
          created_at: string
          every_minutes: number
          id: string
          kind: string
          last_output: string | null
          last_run_at: string | null
          last_status: string | null
          name: string
          next_run_at: string
          project_id: string
          target: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          every_minutes: number
          id?: string
          kind: string
          last_output?: string | null
          last_run_at?: string | null
          last_status?: string | null
          name: string
          next_run_at?: string
          project_id: string
          target: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          every_minutes?: number
          id?: string
          kind?: string
          last_output?: string | null
          last_run_at?: string | null
          last_status?: string | null
          name?: string
          next_run_at?: string
          project_id?: string
          target?: string
          user_id?: string
        }
        Relationships: []
      }
      app_databases: {
        Row: {
          created_at: string
          created_by: string
          project_id: string
          schema_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          project_id: string
          schema_name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          project_id?: string
          schema_name?: string
        }
        Relationships: []
      }
      app_db_migrations: {
        Row: {
          applied_at: string
          applied_by: string | null
          error: string | null
          id: string
          name: string
          project_id: string
          sql: string
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: string | null
          error?: string | null
          id?: string
          name: string
          project_id: string
          sql: string
          status?: string
          version: number
        }
        Update: {
          applied_at?: string
          applied_by?: string | null
          error?: string | null
          id?: string
          name?: string
          project_id?: string
          sql?: string
          status?: string
          version?: number
        }
        Relationships: []
      }
      app_db_rules: {
        Row: {
          project_id: string
          read_rule: string
          table_name: string
          updated_at: string
          writable_columns: string[]
          write_rule: string
        }
        ComputedFields: never
        Insert: {
          project_id: string
          read_rule?: string
          table_name: string
          updated_at?: string
          writable_columns?: string[]
          write_rule?: string
        }
        Update: {
          project_id?: string
          read_rule?: string
          table_name?: string
          updated_at?: string
          writable_columns?: string[]
          write_rule?: string
        }
        Relationships: []
      }
      app_mailbox_messages: {
        Row: {
          body: string
          created_at: string
          direction: string
          external_id: string | null
          from_addr: string
          id: string
          mailbox_id: string
          subject: string
          to_addr: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          direction: string
          external_id?: string | null
          from_addr: string
          id?: string
          mailbox_id: string
          subject?: string
          to_addr: string
        }
        Update: {
          body?: string
          created_at?: string
          direction?: string
          external_id?: string | null
          from_addr?: string
          id?: string
          mailbox_id?: string
          subject?: string
          to_addr?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_mailbox_messages_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "app_mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      app_mailboxes: {
        Row: {
          address: string
          created_at: string
          id: string
          password_hash: string
          project_id: string
          quota_gb: number
          session_expires_at: string | null
          session_hash: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          id?: string
          password_hash: string
          project_id: string
          quota_gb?: number
          session_expires_at?: string | null
          session_hash?: string | null
          status?: string
        }
        Update: {
          address?: string
          created_at?: string
          id?: string
          password_hash?: string
          project_id?: string
          quota_gb?: number
          session_expires_at?: string | null
          session_hash?: string | null
          status?: string
        }
        Relationships: []
      }
      bot_cron_key: {
        Row: {
          id: number
          token: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          token: string
        }
        Update: {
          id?: number
          token?: string
        }
        Relationships: []
      }
      bot_runner_token: {
        Row: {
          id: number
          last_run_at: string | null
          last_summary: Json | null
          token: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          last_run_at?: string | null
          last_summary?: Json | null
          token?: string
        }
        Update: {
          id?: number
          last_run_at?: string | null
          last_summary?: Json | null
          token?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          created_at: string
          id: string
          model: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          model?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          model?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_purchases: {
        Row: {
          amount_cents: number
          completed_at: string | null
          created_at: string
          credits: number
          currency: string
          id: string
          pack_id: string
          refunded_at: string | null
          refunded_credits: number
          status: string
          stripe_session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          completed_at?: string | null
          created_at?: string
          credits: number
          currency?: string
          id?: string
          pack_id: string
          refunded_at?: string | null
          refunded_credits?: number
          status?: string
          stripe_session_id?: string | null
          user_id: string
        }
        Update: {
          amount_cents?: number
          completed_at?: string | null
          created_at?: string
          credits?: number
          currency?: string
          id?: string
          pack_id?: string
          refunded_at?: string | null
          refunded_credits?: number
          status?: string
          stripe_session_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      developer_subscriptions: {
        Row: {
          created_at: string
          current_period_end: string | null
          plan: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_period_end?: string | null
          plan?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          plan?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      domain_listings: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          is_demo: boolean
          name: string
          price_cents: number
          project_id: string
          renewal_price_cents: number | null
          reserved_order: string | null
          reserved_until: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          is_demo?: boolean
          name: string
          price_cents: number
          project_id: string
          renewal_price_cents?: number | null
          reserved_order?: string | null
          reserved_until?: string | null
          status?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          is_demo?: boolean
          name?: string
          price_cents?: number
          project_id?: string
          renewal_price_cents?: number | null
          reserved_order?: string | null
          reserved_until?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "domain_listings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_offers: {
        Row: {
          account_id: string
          amount_cents: number
          created_at: string
          id: string
          listing_id: string
          message: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_cents: number
          created_at?: string
          id?: string
          listing_id: string
          message?: string
          project_id: string
        }
        Update: {
          account_id?: string
          amount_cents?: number
          created_at?: string
          id?: string
          listing_id?: string
          message?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "domain_offers_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "domain_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "domain_offers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_order_items: {
        Row: {
          listing_id: string
          name: string
          order_id: string
          price_cents: number
          renewal_price_cents: number | null
        }
        ComputedFields: never
        Insert: {
          listing_id: string
          name: string
          order_id: string
          price_cents: number
          renewal_price_cents?: number | null
        }
        Update: {
          listing_id?: string
          name?: string
          order_id?: string
          price_cents?: number
          renewal_price_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "domain_order_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "domain_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "domain_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "domain_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_orders: {
        Row: {
          account_id: string
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          id: string
          paid_at: string | null
          project_id: string
          status: string
          stripe_customer_id: string | null
          stripe_session_id: string | null
          stripe_subscription_id: string | null
          subscription_status: string | null
          total_cents: number
          transfer_account: string | null
          transfer_method: string | null
          transfer_note: string | null
          transfer_registrar: string | null
          transfer_status: string
          transfer_updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          paid_at?: string | null
          project_id: string
          status?: string
          stripe_customer_id?: string | null
          stripe_session_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string | null
          total_cents: number
          transfer_account?: string | null
          transfer_method?: string | null
          transfer_note?: string | null
          transfer_registrar?: string | null
          transfer_status?: string
          transfer_updated_at?: string | null
        }
        Update: {
          account_id?: string
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          id?: string
          paid_at?: string | null
          project_id?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_session_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string | null
          total_cents?: number
          transfer_account?: string | null
          transfer_method?: string | null
          transfer_note?: string | null
          transfer_registrar?: string | null
          transfer_status?: string
          transfer_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "domain_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_transfer_requests: {
        Row: {
          account_id: string
          contact_email: string | null
          created_at: string
          current_registrar: string
          domain: string
          id: string
          offer_percent: number
          offer_scope: string
          project_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          contact_email?: string | null
          created_at?: string
          current_registrar: string
          domain: string
          id?: string
          offer_percent?: number
          offer_scope?: string
          project_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          contact_email?: string | null
          created_at?: string
          current_registrar?: string
          domain?: string
          id?: string
          offer_percent?: number
          offer_scope?: string
          project_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "domain_transfer_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "project_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "domain_transfer_requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      error_logs: {
        Row: {
          created_at: string
          id: string
          message: string
          metadata: Json | null
          service: string
          severity: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          metadata?: Json | null
          service: string
          severity?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          metadata?: Json | null
          service?: string
          severity?: string
          user_id?: string | null
        }
        Relationships: []
      }
      free_fix_usage: {
        Row: {
          day: string
          used: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day?: string
          used?: number
          user_id: string
        }
        Update: {
          day?: string
          used?: number
          user_id?: string
        }
        Relationships: []
      }
      generations: {
        Row: {
          created_at: string
          id: string
          job_id: string | null
          metadata: Json | null
          model: string | null
          output_url: string | null
          prompt: string
          provider: string | null
          status: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          job_id?: string | null
          metadata?: Json | null
          model?: string | null
          output_url?: string | null
          prompt: string
          provider?: string | null
          status?: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string | null
          metadata?: Json | null
          model?: string | null
          output_url?: string | null
          prompt?: string
          provider?: string | null
          status?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      github_connections: {
        Row: {
          access_token: string
          avatar_url: string | null
          created_at: string
          login: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          avatar_url?: string | null
          created_at?: string
          login: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          avatar_url?: string | null
          created_at?: string
          login?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      github_oauth_states: {
        Row: {
          created_at: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          state: string
          user_id: string
        }
        Update: {
          created_at?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email_builds: boolean
          email_credits: boolean
          email_product: boolean
          email_publish: boolean
          email_security: boolean
          in_app: boolean
          notify_domains: boolean
          notify_publish: boolean
          toasts: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_builds?: boolean
          email_credits?: boolean
          email_product?: boolean
          email_publish?: boolean
          email_security?: boolean
          in_app?: boolean
          notify_domains?: boolean
          notify_publish?: boolean
          toasts?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          email_builds?: boolean
          email_credits?: boolean
          email_product?: boolean
          email_publish?: boolean
          email_security?: boolean
          in_app?: boolean
          notify_domains?: boolean
          notify_publish?: boolean
          toasts?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          email_status: string | null
          id: string
          kind: string
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          email_status?: string | null
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          email_status?: string | null
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      pricing_settings: {
        Row: {
          data: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      private_video_sources: {
        Row: {
          generation_id: string
          source_url: string
        }
        ComputedFields: never
        Insert: {
          generation_id: string
          source_url: string
        }
        Update: {
          generation_id?: string
          source_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "private_video_sources_generation_id_fkey"
            columns: ["generation_id"]
            isOneToOne: true
            referencedRelation: "generations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          credit_carry: number
          daily_credits: number
          daily_credits_reset_on: string
          default_image_model: string | null
          default_text_model: string | null
          default_video_model: string | null
          display_name: string | null
          id: string
          purchased_credits: number
          suspended: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          credit_carry?: number
          daily_credits?: number
          daily_credits_reset_on?: string
          default_image_model?: string | null
          default_text_model?: string | null
          default_video_model?: string | null
          display_name?: string | null
          id: string
          purchased_credits?: number
          suspended?: boolean
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          credit_carry?: number
          daily_credits?: number
          daily_credits_reset_on?: string
          default_image_model?: string | null
          default_text_model?: string | null
          default_video_model?: string | null
          display_name?: string | null
          id?: string
          purchased_credits?: number
          suspended?: boolean
        }
        Relationships: []
      }
      project_accounts: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          email_verified: boolean
          id: string
          last_sign_in_at: string | null
          password_hash: string | null
          phone: string | null
          phone_verified: boolean
          project_id: string
          provider: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          email_verified?: boolean
          id?: string
          last_sign_in_at?: string | null
          password_hash?: string | null
          phone?: string | null
          phone_verified?: boolean
          project_id: string
          provider?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          email_verified?: boolean
          id?: string
          last_sign_in_at?: string | null
          password_hash?: string | null
          phone?: string | null
          phone_verified?: boolean
          project_id?: string
          provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_accounts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_ai_keys: {
        Row: {
          gemini_api_key: string | null
          grok_api_key: string | null
          lovable_api_key: string | null
          openai_api_key: string | null
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          gemini_api_key?: string | null
          grok_api_key?: string | null
          lovable_api_key?: string | null
          openai_api_key?: string | null
          project_id: string
          updated_at?: string
        }
        Update: {
          gemini_api_key?: string | null
          grok_api_key?: string | null
          lovable_api_key?: string | null
          openai_api_key?: string | null
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_ai_keys_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_app_rows: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          owner: string | null
          project_id: string
          tbl: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          owner?: string | null
          project_id: string
          tbl: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          owner?: string | null
          project_id?: string
          tbl?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_auth_settings: {
        Row: {
          apple_enabled: boolean
          apple_key_id: string | null
          apple_private_key: string | null
          apple_services_id: string | null
          apple_team_id: string | null
          email_enabled: boolean
          google_client_id: string | null
          google_client_secret: string | null
          google_enabled: boolean
          phone_enabled: boolean
          project_id: string
          require_email_verification: boolean
          twilio_account_sid: string | null
          twilio_auth_token: string | null
          twilio_from: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apple_enabled?: boolean
          apple_key_id?: string | null
          apple_private_key?: string | null
          apple_services_id?: string | null
          apple_team_id?: string | null
          email_enabled?: boolean
          google_client_id?: string | null
          google_client_secret?: string | null
          google_enabled?: boolean
          phone_enabled?: boolean
          project_id: string
          require_email_verification?: boolean
          twilio_account_sid?: string | null
          twilio_auth_token?: string | null
          twilio_from?: string | null
          updated_at?: string
        }
        Update: {
          apple_enabled?: boolean
          apple_key_id?: string | null
          apple_private_key?: string | null
          apple_services_id?: string | null
          apple_team_id?: string | null
          email_enabled?: boolean
          google_client_id?: string | null
          google_client_secret?: string | null
          google_enabled?: boolean
          phone_enabled?: boolean
          project_id?: string
          require_email_verification?: boolean
          twilio_account_sid?: string | null
          twilio_auth_token?: string | null
          twilio_from?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_auth_settings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_bot_fills: {
        Row: {
          account_id: string
          filled_at: string
          notional: number
          order_id: string
          project_id: string
          qty: number
          side: string
          symbol: string
          trade_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          filled_at: string
          notional: number
          order_id: string
          project_id: string
          qty: number
          side: string
          symbol: string
          trade_id: string
        }
        Update: {
          account_id?: string
          filled_at?: string
          notional?: number
          order_id?: string
          project_id?: string
          qty?: number
          side?: string
          symbol?: string
          trade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_bot_fills_project_id_account_id_symbol_order_id_fkey"
            columns: ["project_id", "account_id", "symbol", "order_id"]
            isOneToOne: false
            referencedRelation: "project_bot_orders"
            referencedColumns: [
              "project_id",
              "account_id",
              "symbol",
              "order_id",
            ]
          },
        ]
      }
      project_bot_orders: {
        Row: {
          account_id: string
          order_id: string
          placed_at: string
          project_id: string
          side: string
          symbol: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          order_id: string
          placed_at: string
          project_id: string
          side: string
          symbol: string
        }
        Update: {
          account_id?: string
          order_id?: string
          placed_at?: string
          project_id?: string
          side?: string
          symbol?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_bot_orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "project_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_bot_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_build_runs: {
        Row: {
          created_at: string
          free_fix: boolean
          free_fix_day: string | null
          held: number
          id: string
          live_text: string
          live_updated_at: string | null
          project_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          free_fix?: boolean
          free_fix_day?: string | null
          held?: number
          id: string
          live_text?: string
          live_updated_at?: string | null
          project_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          free_fix?: boolean
          free_fix_day?: string | null
          held?: number
          id?: string
          live_text?: string
          live_updated_at?: string | null
          project_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_build_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_code_protection: {
        Row: {
          block_copy: boolean
          hide_code: boolean
          obfuscate_publish: boolean
          project_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          block_copy?: boolean
          hide_code?: boolean
          obfuscate_publish?: boolean
          project_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          block_copy?: boolean
          hide_code?: boolean
          obfuscate_publish?: boolean
          project_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_email_codes: {
        Row: {
          account_id: string
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          project_id: string
          purpose: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          project_id: string
          purpose: string
        }
        Update: {
          account_id?: string
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          project_id?: string
          purpose?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_email_codes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "project_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_email_codes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_files: {
        Row: {
          content: string
          created_at: string
          id: string
          path: string
          project_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          path: string
          project_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          path?: string
          project_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_fn_config: {
        Row: {
          account_id: string
          config_key: string
          config_value: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          config_key: string
          config_value?: string
          project_id: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          config_key?: string
          config_value?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_fn_stats: {
        Row: {
          account_id: string
          created_at: string
          data: NonNullable<Json>
          id: string
          kind: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          kind: string
          project_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          kind?: string
          project_id?: string
        }
        Relationships: []
      }
      project_fn_tick_lock: {
        Row: {
          account_id: string
          last_tick_at: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          last_tick_at?: string
          project_id: string
        }
        Update: {
          account_id?: string
          last_tick_at?: string
          project_id?: string
        }
        Relationships: []
      }
      project_oauth_states: {
        Row: {
          created_at: string
          nonce: string
          project_id: string
          state_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          nonce: string
          project_id: string
          state_hash: string
        }
        Update: {
          created_at?: string
          nonce?: string
          project_id?: string
          state_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_oauth_states_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_secrets: {
        Row: {
          created_at: string
          id: string
          name: string
          project_id: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          project_id: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_secrets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_sessions: {
        Row: {
          account_id: string
          created_at: string
          expires_at: string
          project_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          expires_at: string
          project_id: string
          token_hash: string
        }
        Update: {
          account_id?: string
          created_at?: string
          expires_at?: string
          project_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "project_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      project_version_files: {
        Row: {
          content: string
          id: string
          path: string
          user_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          id?: string
          path: string
          user_id: string
          version_id: string
        }
        Update: {
          content?: string
          id?: string
          path?: string
          user_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_version_files_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "project_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      project_versions: {
        Row: {
          created_at: string
          description: string | null
          id: string
          project_id: string
          user_id: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          project_id: string
          user_id: string
          version_number: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          project_id?: string
          user_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          banner_url: string | null
          created_at: string
          custom_domain: string | null
          custom_domain_verified: boolean
          description: string | null
          email_domain: string | null
          email_domain_verified: boolean
          icon_url: string | null
          id: string
          in_marketplace: boolean
          is_published: boolean
          logo_url: string | null
          marketplace_category: string | null
          marketplace_contact: string | null
          marketplace_content: string | null
          marketplace_currency: string
          marketplace_listed_at: string | null
          marketplace_price_cents: number | null
          marketplace_tags: string[]
          name: string
          preview_url: string | null
          published_at: string | null
          published_slug: string | null
          published_url: string | null
          sandbox_id: string | null
          supabase_anon_key: string | null
          supabase_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          banner_url?: string | null
          created_at?: string
          custom_domain?: string | null
          custom_domain_verified?: boolean
          description?: string | null
          email_domain?: string | null
          email_domain_verified?: boolean
          icon_url?: string | null
          id?: string
          in_marketplace?: boolean
          is_published?: boolean
          logo_url?: string | null
          marketplace_category?: string | null
          marketplace_contact?: string | null
          marketplace_content?: string | null
          marketplace_currency?: string
          marketplace_listed_at?: string | null
          marketplace_price_cents?: number | null
          marketplace_tags?: string[]
          name: string
          preview_url?: string | null
          published_at?: string | null
          published_slug?: string | null
          published_url?: string | null
          sandbox_id?: string | null
          supabase_anon_key?: string | null
          supabase_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          banner_url?: string | null
          created_at?: string
          custom_domain?: string | null
          custom_domain_verified?: boolean
          description?: string | null
          email_domain?: string | null
          email_domain_verified?: boolean
          icon_url?: string | null
          id?: string
          in_marketplace?: boolean
          is_published?: boolean
          logo_url?: string | null
          marketplace_category?: string | null
          marketplace_contact?: string | null
          marketplace_content?: string | null
          marketplace_currency?: string
          marketplace_listed_at?: string | null
          marketplace_price_cents?: number | null
          marketplace_tags?: string[]
          name?: string
          preview_url?: string | null
          published_at?: string | null
          published_slug?: string | null
          published_url?: string | null
          sandbox_id?: string | null
          supabase_anon_key?: string | null
          supabase_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_credentials: {
        Row: {
          api_key: string
          base_url: string | null
          kind: string
          last_four: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          api_key: string
          base_url?: string | null
          kind: string
          last_four?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          api_key?: string
          base_url?: string | null
          kind?: string
          last_four?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      provider_settings: {
        Row: {
          default_model: string | null
          enabled: boolean
          kind: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          default_model?: string | null
          enabled?: boolean
          kind: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          default_model?: string | null
          enabled?: boolean
          kind?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      reply_feedback: {
        Row: {
          created_at: string
          id: string
          project_id: string
          prompt: string
          rating: string
          reply: string
          reply_key: string
          reply_kind: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          prompt?: string
          rating: string
          reply?: string
          reply_key: string
          reply_kind?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          prompt?: string
          rating?: string
          reply?: string
          reply_key?: string
          reply_kind?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reply_feedback_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      sandboxes: {
        Row: {
          created_at: string
          error: string | null
          expires_at: string | null
          external_id: string | null
          id: string
          logs: string
          preview_url: string | null
          project_id: string
          provider: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          logs?: string
          preview_url?: string | null
          project_id: string
          provider: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          logs?: string
          preview_url?: string | null
          project_id?: string
          provider?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sandboxes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      site_visits: {
        Row: {
          country: string | null
          created_at: string
          device: string | null
          id: string
          path: string
          referrer: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          device?: string | null
          id?: string
          path: string
          referrer?: string | null
          session_id: string
        }
        Update: {
          country?: string | null
          created_at?: string
          device?: string | null
          id?: string
          path?: string
          referrer?: string | null
          session_id?: string
        }
        Relationships: []
      }
      supabase_connections: {
        Row: {
          access_token: string
          created_at: string
          expires_at: string
          pending_project_id: string | null
          project_refs: string[] | null
          refresh_token: string | null
          scope: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          created_at?: string
          expires_at: string
          pending_project_id?: string | null
          project_refs?: string[] | null
          refresh_token?: string | null
          scope?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          created_at?: string
          expires_at?: string
          pending_project_id?: string | null
          project_refs?: string[] | null
          refresh_token?: string | null
          scope?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      supabase_oauth_states: {
        Row: {
          code_verifier: string
          created_at: string
          project_id: string | null
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_verifier: string
          created_at?: string
          project_id?: string | null
          state: string
          user_id: string
        }
        Update: {
          code_verifier?: string
          created_at?: string
          project_id?: string | null
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          key_prefix: string
          last_four: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          last_four?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          last_four?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vibesave_banner_displays: {
        Row: {
          banner_id: string
          clicked: boolean
          created_at: string
          device: string
          display_id: string
          placement: string
        }
        ComputedFields: never
        Insert: {
          banner_id: string
          clicked?: boolean
          created_at?: string
          device?: string
          display_id: string
          placement: string
        }
        Update: {
          banner_id?: string
          clicked?: boolean
          created_at?: string
          device?: string
          display_id?: string
          placement?: string
        }
        Relationships: []
      }
      vibesave_download_events: {
        Row: {
          created_at: string
          id: string
          outcome: string
          platform: string
          reason: string | null
          signed_in: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          outcome: string
          platform: string
          reason?: string | null
          signed_in?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          outcome?: string
          platform?: string
          reason?: string | null
          signed_in?: boolean
        }
        Relationships: []
      }
      vibesave_install_events: {
        Row: {
          created_at: string
          event: string
          guide: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          guide?: string | null
          id?: string
        }
        Update: {
          created_at?: string
          event?: string
          guide?: string | null
          id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      appdb_exec: {
        Args: { _params?: Json; _project_id: string; _sql: string }
        Returns: Json
      }
      appdb_provision: {
        Args: { _project_id: string; _user: string }
        Returns: string
      }
      appdb_schema: { Args: { _project_id: string }; Returns: Json }
      cancel_project_build: {
        Args: {
          _failed?: boolean
          _id: string
          _project: string
          _user: string
        }
        Returns: string
      }
      claim_bot_tick: {
        Args: {
          _account_id: string
          _project_id: string
          _window_seconds?: number
        }
        Returns: boolean
      }
      claim_free_fix: {
        Args: { _limit: number; _user_id: string }
        Returns: boolean
      }
      claim_free_fix_day: {
        Args: { _limit: number; _user_id: string }
        Returns: string
      }
      complete_domain_order: {
        Args: {
          p_amount: number
          p_currency: string
          p_order: string
          p_session: string
        }
        Returns: boolean
      }
      duplicate_project: {
        Args: { _name: string; _source: string; _unconnected_client: string }
        Returns: string
      }
      finish_project_build: {
        Args: {
          _apply: boolean
          _cost: number
          _description: string
          _id: string
          _operations: Json
          _user: string
        }
        Returns: Json
      }
      grant_credits: {
        Args: { _amount: number; _user_id: string }
        Returns: number
      }
      grant_credits_frac: {
        Args: { _amount: number; _user_id: string }
        Returns: number
      }
      project_fn_confirmed_volume: {
        Args: { _account_id: string; _hours?: number; _project_id: string }
        Returns: {
          hour: string
          notional: number
          qty: number
          side: string
          trade_count: number
        }[]
      }
      project_fn_flow_summary: {
        Args: { _account_id: string; _hours?: number; _project_id: string }
        Returns: Json
      }
      project_fn_volume_hourly: {
        Args: {
          _account_id: string
          _filled?: boolean
          _hours?: number
          _project_id: string
        }
        Returns: {
          hour: string
          notional: number
          qty: number
          side: string
          trade_count: number
        }[]
      }
      release_free_fix: { Args: { _user_id: string }; Returns: undefined }
      release_free_fix_day: {
        Args: { _day: string; _user_id: string }
        Returns: undefined
      }
      reserve_domain_order: {
        Args: { p_account: string; p_ids: string[]; p_project: string }
        Returns: string
      }
      reserve_project_active_trade: {
        Args: {
          _account_id: string
          _daily_limit: number
          _every_min: number
          _notional: number
          _now_ms: number
          _project_id: string
          _side: string
        }
        Returns: boolean
      }
      reserve_project_active_trade_seconds: {
        Args: {
          _account_id: string
          _daily_limit: number
          _every_sec: number
          _notional: number
          _now_ms: number
          _project_id: string
          _side: string
        }
        Returns: boolean
      }
      reverse_credit_purchase: {
        Args: { _fraction: number; _session_id: string }
        Returns: number
      }
      spend_credits: {
        Args: { _allow_free?: boolean; _amount: number; _user_id: string }
        Returns: {
          daily_credits: number
          ok: boolean
          purchased_credits: number
        }[]
      }
      spend_credits_frac: {
        Args: { _allow_free?: boolean; _amount: number; _user_id: string }
        Returns: {
          carry: number
          daily_credits: number
          ok: boolean
          purchased_credits: number
        }[]
      }
      start_project_build: {
        Args: {
          _allow_free: boolean
          _free_fix: boolean
          _held: number
          _id: string
          _project: string
          _user: string
        }
        Returns: Json
      }
      vibesave_banner_breakdowns: {
        Args: { since_time: string }
        Returns: {
          banner_id: string
          clicks: number
          device: string
          impressions: number
          placement: string
        }[]
      }
      vibesave_banner_stats: {
        Args: { since_time: string }
        Returns: {
          banner_id: string
          clicks: number
          impressions: number
        }[]
      }
    }
    Enums: {
      app_role: "SUPER_ADMIN" | "ADMIN" | "SUPPORT" | "MODERATOR" | "ANALYST"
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
    Enums: {
      app_role: ["SUPER_ADMIN", "ADMIN", "SUPPORT", "MODERATOR", "ANALYST"],
    },
  },
} as const
