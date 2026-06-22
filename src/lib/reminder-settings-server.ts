import "server-only";

import type { getCrmSessionUser } from "@/lib/crm-session";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>;

export type ReminderSettings = {
  id?: string;
  scope_key: string;
  team_name: string | null;
  is_active: boolean;
  today_follow_enabled: boolean;
  overdue_enabled: boolean;
  inactive_enabled: boolean;
  inactive_days: number;
  feishu_followup_enabled: boolean;
  feishu_leak_enabled: boolean;
  morning_push_time: string;
  evening_push_time: string;
  night_push_time: string;
  updated_by?: string | null;
  updated_at?: string;
};

export const defaultReminderSettings: ReminderSettings = {
  scope_key: "global",
  team_name: null,
  is_active: true,
  today_follow_enabled: true,
  overdue_enabled: true,
  inactive_enabled: true,
  inactive_days: 3,
  feishu_followup_enabled: true,
  feishu_leak_enabled: true,
  morning_push_time: "10:30",
  evening_push_time: "17:30",
  night_push_time: "20:30",
};

export function isMissingReminderSettingsTable(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("reminder_settings"));
}

export function reminderScopeForUser(user: Pick<SessionUser, "role_id" | "team_name">) {
  return user.role_id === "manager"
    ? { scopeKey: `team:${user.team_name || "未分组"}`, teamName: user.team_name || "未分组" }
    : { scopeKey: "global", teamName: null };
}

export async function getReminderSettings(user: Pick<SessionUser, "role_id" | "team_name">) {
  const scope = reminderScopeForUser(user);
  const supabase = getSupabaseAdminClient();
  const result = await supabase.from("reminder_settings").select("*").eq("scope_key", scope.scopeKey).maybeSingle();
  if (isMissingReminderSettingsTable(result.error)) {
    return { settings: { ...defaultReminderSettings, scope_key: scope.scopeKey, team_name: scope.teamName }, tableReady: false };
  }
  if (result.error) throw result.error;
  return {
    settings: result.data || { ...defaultReminderSettings, scope_key: scope.scopeKey, team_name: scope.teamName },
    tableReady: true,
  };
}
