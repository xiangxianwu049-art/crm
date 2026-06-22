import "server-only";

import type { getCrmSessionUser } from "@/lib/crm-session";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>;

export type SourceChannel = {
  id: string;
  name: string;
  category: string;
  team_name: string | null;
  is_active: boolean;
  sort_order: number;
  remark: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export const defaultChannels: SourceChannel[] = [
  { id: "default-sales", name: "销售录入", category: "手动录入", team_name: null, is_active: true, sort_order: 10, remark: "业务员手动录入客户", created_by: "system", created_at: "", updated_at: "" },
  { id: "default-import", name: "表格导入", category: "批量导入", team_name: null, is_active: true, sort_order: 20, remark: "Excel / CSV 导入客户", created_by: "system", created_at: "", updated_at: "" },
  { id: "default-ad", name: "广告线索", category: "广告投放", team_name: null, is_active: true, sort_order: 30, remark: "广告渠道获取的新线索", created_by: "system", created_at: "", updated_at: "" },
  { id: "default-referral", name: "渠道转介绍", category: "渠道合作", team_name: null, is_active: true, sort_order: 40, remark: "合作方或老客户转介绍", created_by: "system", created_at: "", updated_at: "" },
];

export function isMissingSourceChannelsTable(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("source_channels"));
}

export function canManageSourceChannel(user: Pick<SessionUser, "role_id">) {
  return ["manager", "admin", "boss"].includes(user.role_id);
}

export function channelVisibleToUser(channel: Pick<SourceChannel, "team_name">, user: Pick<SessionUser, "role_id" | "team_name">) {
  if (user.role_id === "admin" || user.role_id === "boss") return true;
  return !channel.team_name || channel.team_name === (user.team_name || "未分组");
}

export async function listSourceChannels(user: Pick<SessionUser, "role_id" | "team_name">, activeOnly = false) {
  const supabase = getSupabaseAdminClient();
  let query = supabase.from("source_channels").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  if (activeOnly) query = query.eq("is_active", true);
  const result = await query;
  if (isMissingSourceChannelsTable(result.error)) {
    return { channels: activeOnly ? defaultChannels.filter((item) => item.is_active) : defaultChannels, tableReady: false };
  }
  if (result.error) throw result.error;
  return {
    channels: (result.data || []).filter((channel) => channelVisibleToUser(channel, user)),
    tableReady: true,
  };
}
