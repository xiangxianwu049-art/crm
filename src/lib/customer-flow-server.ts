import "server-only";

import type { getCrmSessionUser } from "@/lib/crm-session";
import { getDirectReportUsernames, isCustomerVisibleToUser } from "@/lib/organization-server";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>;

export type CustomerFlowSettings = {
  id?: string;
  scope_key: string;
  team_name: string | null;
  is_active: boolean;
  auto_open_sea_enabled: boolean;
  inactive_days: number;
  lost_contact_days: number;
  auto_reassign_enabled: boolean;
  reassign_after_days: number;
  updated_by?: string;
  updated_at?: string;
};

export const defaultCustomerFlowSettings: CustomerFlowSettings = {
  scope_key: "global",
  team_name: null,
  is_active: true,
  auto_open_sea_enabled: true,
  inactive_days: 7,
  lost_contact_days: 30,
  auto_reassign_enabled: false,
  reassign_after_days: 4,
};

export function isMissingCustomerFlowTable(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("customer_flow_settings"));
}

export function flowScopeForUser(user: SessionUser) {
  return user.role_id === "manager"
    ? { scopeKey: `team:${user.team_name || "未分组"}`, teamName: user.team_name || "未分组" }
    : { scopeKey: "global", teamName: null };
}

export async function getCustomerFlowSettings(user: SessionUser) {
  const supabase = getSupabaseAdminClient();
  const scope = flowScopeForUser(user);
  const result = await supabase.from("customer_flow_settings").select("*").eq("scope_key", scope.scopeKey).maybeSingle();
  if (isMissingCustomerFlowTable(result.error)) {
    return { settings: { ...defaultCustomerFlowSettings, scope_key: scope.scopeKey, team_name: scope.teamName }, tableReady: false };
  }
  if (result.error) throw result.error;
  return {
    settings: result.data || { ...defaultCustomerFlowSettings, scope_key: scope.scopeKey, team_name: scope.teamName },
    tableReady: true,
  };
}

function elapsedDays(value: string | null | undefined, now: Date) {
  if (!value) return 0;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 0;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86_400_000));
}

export async function runCustomerFlow(user: SessionUser) {
  const { settings, tableReady } = await getCustomerFlowSettings(user);
  if (!tableReady) return { tableReady: false, checked: 0, movedToOpenSea: 0, movedToReassign: 0 };

  const supabase = getSupabaseAdminClient();
  const allSettingsResult = user.role_id === "manager"
    ? { data: [settings], error: null }
    : await supabase.from("customer_flow_settings").select("*");
  if (allSettingsResult.error) throw allSettingsResult.error;
  const settingsByScope = new Map((allSettingsResult.data || []).map((item) => [item.scope_key, item]));
  const globalSettings = settingsByScope.get("global") || settings;
  const directReports = user.role_id === "manager"
    ? await getDirectReportUsernames(supabase, user.username, user.team_name)
    : new Set<string>();
  const result = await supabase.from("customers").select("*").in("pool", ["mine", "important"]).limit(2000);
  if (result.error) throw result.error;
  const customers = (result.data || []).filter((customer) => isCustomerVisibleToUser(customer, user, directReports));
  const now = new Date();
  const updates: Array<{ customer: (typeof customers)[number]; pool: "openSea" | "reassign"; action: string; reason: string }> = [];

  for (const customer of customers) {
    const applicable = user.role_id === "manager"
      ? settings
      : settingsByScope.get(`team:${customer.team_name || "未分组"}`) || globalSettings;
    if (!applicable.is_active) continue;
    if (["放款成功", "贷后维护"].includes(customer.stage)) continue;
    const inactiveDays = elapsedDays(customer.last_follow_at || customer.lead_created_at || customer.created_at || customer.created_date, now);
    if (applicable.auto_reassign_enabled && customer.lead_follow_status === "need_reassign" && inactiveDays >= applicable.reassign_after_days) {
      updates.push({ customer, pool: "reassign", action: "系统自动转入再分配池", reason: `新数据第${applicable.reassign_after_days}天仍未有效跟出` });
      continue;
    }
    const lostDays = Math.max(Number(customer.lost_days || 0), inactiveDays);
    if (applicable.auto_open_sea_enabled && (inactiveDays >= applicable.inactive_days || lostDays >= applicable.lost_contact_days)) {
      updates.push({
        customer,
        pool: "openSea",
        action: "系统自动转入公海",
        reason: inactiveDays >= applicable.inactive_days ? `连续${applicable.inactive_days}天未跟进` : `客户失联超过${applicable.lost_contact_days}天`,
      });
    }
  }

  for (const item of updates) {
    let changes = {
      owner: null, owner_id: null, pool: item.pool, next_follow_at: null,
      reassign_reason: item.pool === "reassign" ? item.reason : null,
      current_owner_assigned_at: null,
      current_owner_assigned_by: null,
      current_owner_followed_at: null,
      updated_at: now.toISOString(),
    };
    while (true) {
      const { error } = await supabase.from("customers").update(changes).eq("id", item.customer.id);
      if (!error) break;
      const missingColumn = getMissingOptionalCustomerColumn(error);
      if (!missingColumn || !(missingColumn in changes)) throw error;
      changes = omitCustomerColumn(changes, missingColumn);
    }
  }
  if (updates.length) {
    const { error } = await supabase.from("operation_logs").insert(updates.map((item) => ({
      id: crypto.randomUUID(), customer_id: item.customer.id, customer_name: item.customer.name,
      operator: "系统", action: item.action, reason: item.reason,
    })));
    if (error) console.warn("[Customer flow] 流转成功，但操作日志写入失败：", error.message);
  }
  return {
    tableReady: true,
    checked: customers.length,
    movedToOpenSea: updates.filter((item) => item.pool === "openSea").length,
    movedToReassign: updates.filter((item) => item.pool === "reassign").length,
  };
}
