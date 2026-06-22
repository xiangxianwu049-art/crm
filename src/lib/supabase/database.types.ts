export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type CustomerRow = {
  id: string; name: string; company: string; phone: string; product: string; value: string;
  requested_amount?: number | null; phone_normalized?: string | null;
  stage: string; owner: string | null; owner_id: string | null; team_name: string | null; days: number; level: string; pool: "mine" | "important" | "openSea" | "publicPool" | "reassign";
  reassign_reason: string | null; created_by: string | null;
  next_follow_at: string | null; source: string | null; created_date: string | null; lost_days: number;
  wechat: string | null; occupation: string | null; provident_fund: string | null; monthly_income: string | null;
  total_debt: string | null; online_loan: string | null; credit_card_debt: string | null; inquiry_count: number;
  tags: string[]; lead_created_at?: string | null; first_contacted_at?: string | null; effective_contact_at?: string | null;
  lead_follow_status?: string | null; no_need_full_follow?: boolean | null; no_need_reason?: string | null;
  change_owner_suggested_at?: string | null; change_owner_reason?: string | null;
  current_owner_assigned_at?: string | null; current_owner_assigned_by?: string | null; current_owner_followed_at?: string | null;
  last_follow_at?: string | null; last_follow_summary?: string | null; created_at: string; updated_at: string;
};

type CustomerInsert = Omit<CustomerRow, "created_at" | "updated_at" | "phone_normalized" | "requested_amount"> & {
  requested_amount?: number | null;
  created_at?: string;
  updated_at?: string;
};

export type Database = {
  public: {
    Tables: {
      roles: Table<{ id: string; name: string; permissions: Json; created_at: string; updated_at: string }>;
      permissions: Table<{ id: string; name: string; description: string | null; created_at: string; updated_at: string }, { id: string; name: string; description?: string | null; created_at?: string; updated_at?: string }>;
      role_permissions: Table<{ role_id: string; permission_id: string; created_at: string }, { role_id: string; permission_id: string; created_at?: string }>;
      users: Table<{ id: string; username: string; display_name: string; role_id: string; team_name: string | null; manager_username: string | null; is_active: boolean; password_hash: string; created_at: string; updated_at: string }>;
      customers: Table<CustomerRow, CustomerInsert>;
      assignment_rules: Table<{ id: string; name: string; team_name: string | null; source: string | null; strategy: "round_robin" | "least_customers"; assignee_usernames: string[]; daily_limit: number; priority: number; is_active: boolean; last_assignee_username: string | null; created_by: string; created_at: string; updated_at: string }, { id?: string; name: string; team_name?: string | null; source?: string | null; strategy?: "round_robin" | "least_customers"; assignee_usernames?: string[]; daily_limit?: number; priority?: number; is_active?: boolean; last_assignee_username?: string | null; created_by: string; created_at?: string; updated_at?: string }>;
      assignment_logs: Table<{ id: string; rule_id: string | null; customer_id: string; customer_name: string; assigned_to: string; reason: string | null; created_at: string }, { id?: string; rule_id?: string | null; customer_id: string; customer_name: string; assigned_to: string; reason?: string | null; created_at?: string }>;
      source_channels: Table<{ id: string; name: string; category: string; team_name: string | null; is_active: boolean; sort_order: number; remark: string | null; created_by: string | null; created_at: string; updated_at: string }, { id?: string; name: string; category?: string; team_name?: string | null; is_active?: boolean; sort_order?: number; remark?: string | null; created_by?: string | null; created_at?: string; updated_at?: string }>;
      customer_flow_settings: Table<{ id: string; scope_key: string; team_name: string | null; is_active: boolean; auto_open_sea_enabled: boolean; inactive_days: number; lost_contact_days: number; auto_reassign_enabled: boolean; reassign_after_days: number; updated_by: string | null; created_at: string; updated_at: string }, { id?: string; scope_key: string; team_name?: string | null; is_active?: boolean; auto_open_sea_enabled?: boolean; inactive_days?: number; lost_contact_days?: number; auto_reassign_enabled?: boolean; reassign_after_days?: number; updated_by?: string | null; created_at?: string; updated_at?: string }>;
      reminder_settings: Table<{ id: string; scope_key: string; team_name: string | null; is_active: boolean; today_follow_enabled: boolean; overdue_enabled: boolean; inactive_enabled: boolean; inactive_days: number; feishu_followup_enabled: boolean; feishu_leak_enabled: boolean; morning_push_time: string; evening_push_time: string; night_push_time: string; updated_by: string | null; created_at: string; updated_at: string }, { id?: string; scope_key: string; team_name?: string | null; is_active?: boolean; today_follow_enabled?: boolean; overdue_enabled?: boolean; inactive_enabled?: boolean; inactive_days?: number; feishu_followup_enabled?: boolean; feishu_leak_enabled?: boolean; morning_push_time?: string; evening_push_time?: string; night_push_time?: string; updated_by?: string | null; created_at?: string; updated_at?: string }>;
      feishu_bot_settings: Table<{ id: string; bot_name: string; bot_type: string; webhook_url: string | null; secret: string | null; message_keyword: string | null; is_active: boolean; followup_enabled: boolean; leak_enabled: boolean; updated_by: string | null; created_at: string; updated_at: string }, { id?: string; bot_name?: string; bot_type?: string; webhook_url?: string | null; secret?: string | null; message_keyword?: string | null; is_active?: boolean; followup_enabled?: boolean; leak_enabled?: boolean; updated_by?: string | null; created_at?: string; updated_at?: string }>;
      import_batches: Table<{ id: string; filename: string; total_count: number; success_count: number; duplicate_count: number; error_count: number; skipped_count: number; operator: string; created_at: string }, { id?: string; filename: string; total_count?: number; success_count?: number; duplicate_count?: number; error_count?: number; skipped_count?: number; operator: string; created_at?: string }>;
      follow_records: Table<{ id: string; customer_id: string; customer_name: string | null; action: string; note: string; user_name: string; operator: string | null; method: string | null; result: string | null; content: string | null; tags: Json; is_effective_contact: boolean; is_invalid_contact: boolean; no_need_full_follow: boolean; no_need_reason: string | null; next_follow_at: string | null; created_at: string; updated_at: string }, { id: string; customer_id: string; customer_name?: string | null; action?: string; note: string; user_name: string; operator?: string | null; method?: string | null; result?: string | null; content?: string | null; tags?: Json; is_effective_contact?: boolean; is_invalid_contact?: boolean; no_need_full_follow?: boolean; no_need_reason?: string | null; next_follow_at?: string | null; created_at?: string; updated_at?: string }>;
      customer_notes: Table<{ customer_id: string; content: string; updated_by: string | null; created_at: string; updated_at: string }, { customer_id: string; content: string; updated_by?: string | null; created_at?: string; updated_at?: string }>;
      operation_logs: Table<{ id: string; customer_id: string | null; customer_name: string; operator: string; action: string; reason: string | null; created_at: string; updated_at: string }, { id: string; customer_id?: string | null; customer_name: string; operator: string; action: string; reason?: string | null; created_at?: string; updated_at?: string }>;
      ai_analysis: Table<{
        id: string; customer_id: string; customer_name: string; analysis_text: string | null; completed_at: string;
        probability: number | null; customer_grade: "A" | "B" | "C" | null; risk_level: "低风险" | "中风险" | "高风险" | null;
        profile: string | null; recommended_product: string | null; next_action: string | null; sales_script: string | null;
        customer_profile: string | null; core_pain: string | null; deal_opportunity: string | null; main_objection: string | null;
        trust_breakthrough: string | null; recommended_solution: string | null; phone_script: string | null; wechat_script: string | null;
        manager_alert: string | null; risk_warning: string | null; input_snapshot: Json; created_at: string; updated_at: string;
        provider: string | null; model: string | null; analysis_mode: string | null; analysis_type: string | null; prompt_version: string | null;
        input_summary: string | null; qwen_output: string | null; deepseek_output: string | null; doubao_output: string | null;
        final_output: string | null; output_text: string | null; latency_ms: number | null; tokens_input: number | null; tokens_output: number | null;
        status: string | null; error_message: string | null; created_by: string | null;
      }, {
        id: string; customer_id: string; customer_name: string; analysis_text?: string | null; completed_at?: string;
        probability: number; customer_grade: "A" | "B" | "C"; risk_level: "低风险" | "中风险" | "高风险";
        profile: string; recommended_product?: string | null; next_action: string; sales_script: string;
        customer_profile?: string | null; core_pain?: string | null; deal_opportunity?: string | null; main_objection?: string | null;
        trust_breakthrough?: string | null; recommended_solution?: string | null; phone_script?: string | null; wechat_script?: string | null;
        manager_alert?: string | null; risk_warning?: string | null; input_snapshot?: Json; created_at?: string; updated_at?: string;
        provider?: string | null; model?: string | null; analysis_mode?: string | null; analysis_type?: string | null; prompt_version?: string | null;
        input_summary?: string | null; qwen_output?: string | null; deepseek_output?: string | null; doubao_output?: string | null;
        final_output?: string | null; output_text?: string | null; latency_ms?: number | null; tokens_input?: number | null; tokens_output?: number | null;
        status?: string | null; error_message?: string | null; created_by?: string | null;
      }>;
    };
    Views: Record<string, never>;
    Functions: {
      authenticate_crm_user: {
        Args: { login_username: string; login_password: string };
        Returns: { id: string; username: string; display_name: string; role_id: string }[];
      };
      hash_crm_password: { Args: { raw_password: string }; Returns: string };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
