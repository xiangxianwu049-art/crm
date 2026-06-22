import "server-only";

import { getDirectReportUsernames } from "@/lib/organization-server";
import { getReminderSettings } from "@/lib/reminder-settings-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

type ReminderSessionUser = {
  username: string;
  display_name: string;
  role_id: string;
  team_name: string | null;
};

type ReminderCustomer = {
  id: string;
  name: string;
  owner: string | null;
  team_name: string | null;
  stage: string;
  next_follow_at?: string | null;
  last_follow_at?: string | null;
  last_follow_summary?: string | null;
  created_at: string;
};

export type FollowUpReminder = {
  customerId: string;
  customerName: string;
  owner: string;
  stage: string;
  nextFollowAt: string | null;
  lastFollowAt: string | null;
  lastFollowSummary: string | null;
  overdueDays: number;
};

export type FollowUpReminderGroups = {
  today: FollowUpReminder[];
  overdue: FollowUpReminder[];
  inactiveThreeDays: FollowUpReminder[];
};

function ownsCustomer(owner: string | null, user: ReminderSessionUser) {
  return Boolean(owner && [user.username, user.display_name].includes(owner));
}

function validDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysBetween(earlier: Date, later: Date) {
  return Math.max(0, Math.floor((startOfDay(later).getTime() - startOfDay(earlier).getTime()) / 86_400_000));
}

export async function getFollowUpRemindersForUser(user: ReminderSessionUser): Promise<FollowUpReminderGroups> {
  const supabase = getSupabaseAdminClient();
  const { settings } = await getReminderSettings(user);
  if (!settings.is_active) return { today: [], overdue: [], inactiveThreeDays: [] };
  const { data, error } = await supabase
    .from("customers")
    .select("id,name,owner,team_name,stage,next_follow_at,last_follow_at,last_follow_summary,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;

  let reportUsernames = new Set<string>();
  if (user.role_id === "manager") {
    reportUsernames = await getDirectReportUsernames(supabase, user.username, user.team_name);
  }

  const scoped = (data as ReminderCustomer[]).filter((customer) => {
    if (user.role_id === "admin" || user.role_id === "boss") return true;
    if (ownsCustomer(customer.owner, user)) return true;
    return user.role_id === "manager" && Boolean(customer.owner && reportUsernames.has(customer.owner));
  });

  const now = new Date();
  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const inactiveDaysAgo = new Date(now.getTime() - settings.inactive_days * 86_400_000);

  const toReminder = (customer: ReminderCustomer): FollowUpReminder => {
    const nextFollow = validDate(customer.next_follow_at);
    const lastFollow = validDate(customer.last_follow_at) || validDate(customer.created_at);
    return {
      customerId: customer.id,
      customerName: customer.name,
      owner: customer.owner || "未分配",
      stage: customer.stage,
      nextFollowAt: nextFollow?.toISOString() || customer.next_follow_at || null,
      lastFollowAt: lastFollow?.toISOString() || null,
      lastFollowSummary: customer.last_follow_summary || null,
      overdueDays: nextFollow && nextFollow < today ? daysBetween(nextFollow, now) : 0,
    };
  };

  return {
    today: settings.today_follow_enabled ? scoped.filter((customer) => {
      const nextFollow = validDate(customer.next_follow_at);
      return Boolean(nextFollow && nextFollow >= today && nextFollow < tomorrow);
    }).map(toReminder) : [],
    overdue: settings.overdue_enabled ? scoped.filter((customer) => {
      const nextFollow = validDate(customer.next_follow_at);
      return Boolean(nextFollow && nextFollow < today);
    }).map(toReminder) : [],
    inactiveThreeDays: settings.inactive_enabled ? scoped.filter((customer) => {
      const lastFollow = validDate(customer.last_follow_at) || validDate(customer.created_at);
      return Boolean(lastFollow && lastFollow <= inactiveDaysAgo);
    }).map(toReminder) : [],
  };
}

export function formatFollowUpReminders(groups: FollowUpReminderGroups) {
  const formatItems = (items: FollowUpReminder[], empty: string) => items.length
    ? items.map((item, index) => `${index + 1}. ${item.customerName}｜负责人：${item.owner}｜阶段：${item.stage}${item.overdueDays ? `｜逾期 ${item.overdueDays} 天` : ""}`).join("\n")
    : empty;
  return [
    "【CRM 客户跟进提醒】",
    "",
    `今日应跟进客户（${groups.today.length}）`,
    formatItems(groups.today, "暂无"),
    "",
    `已超时未跟进客户（${groups.overdue.length}）`,
    formatItems(groups.overdue, "暂无"),
    "",
    `3天未跟进客户（${groups.inactiveThreeDays.length}）`,
    formatItems(groups.inactiveThreeDays, "暂无"),
  ].join("\n");
}
