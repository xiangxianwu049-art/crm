import "server-only";

import { getDirectReportUsernames } from "@/lib/organization-server";
import { classifyStoredFollow, isValidFollowAttempt } from "@/lib/lead-follow-rules";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export type LeakStatsUser = { username: string; display_name: string; role_id: string; team_name: string | null };
type LeadCustomer = {
  id: string; name: string; phone: string; owner: string | null; team_name: string | null; created_at: string;
  lead_created_at?: string | null; effective_contact_at?: string | null; lead_follow_status?: string | null;
  no_need_full_follow?: boolean | null; no_need_reason?: string | null; last_follow_at?: string | null; last_follow_summary?: string | null;
  change_owner_suggested_at?: string | null; change_owner_reason?: string | null;
};
type LeadFollow = {
  customer_id: string; operator?: string | null; method?: string | null; result?: string | null; content?: string | null; note?: string | null; tags?: unknown;
  is_effective_contact?: boolean | null; is_invalid_contact?: boolean | null; no_need_full_follow?: boolean | null; created_at: string;
};

export type LeakCustomerStat = {
  customerId: string; customerName: string; phone: string; owner: string; teamName: string; leadCreatedAt: string;
  day: number; followCount: number; validAttemptCount: number; remainingAttempts: number; morningDone: boolean; eveningDone: boolean;
  effective: boolean; exempt: boolean; status: string; lastFollowAt: string | null; lastFollowContent: string | null; aiSuggestion: string;
};

export type OwnerLeakRanking = {
  owner: string; newLeadCount: number; requiredAttempts: number; actualAttempts: number; leakCustomerCount: number;
  effectiveCount: number; effectiveRate: number; dayOneCompletionRate: number; dayTwoThreeCompletionRate: number;
};

export type LeakFollowStats = {
  meta: {
    generatedAt: string; scopeLabel: string; processedCustomers: number; limit: number;
    dayOneRequiredAttempts: number; morningWindow: string; eveningWindow: string;
  };
  summary: {
    todayNewTotal: number; followedCustomers: number; unfollowedCustomers: number; dayOneRequired: number;
    dayOneCompleted: number; dayOneIncomplete: number; effectiveCustomers: number; effectiveRate: number;
  };
  dayOneLeaks: LeakCustomerStat[];
  dayTwoThree: LeakCustomerStat[];
  dayFourReassign: LeakCustomerStat[];
  ranking: OwnerLeakRanking[];
};

const leakStatsCache = new Map<string, { expiresAt: number; value: LeakFollowStats }>();
const CACHE_TTL_MS = 45_000;
const CUSTOMER_COLUMNS = [
  "id", "name", "phone", "owner", "team_name", "created_at",
  "lead_created_at", "effective_contact_at", "lead_follow_status", "no_need_full_follow",
  "no_need_reason", "last_follow_at", "last_follow_summary", "change_owner_suggested_at",
  "change_owner_reason",
];
const FOLLOW_COLUMNS = [
  "customer_id", "operator", "method", "result", "content", "note", "tags",
  "is_effective_contact", "is_invalid_contact", "no_need_full_follow", "created_at",
];

function missingSchemaColumn(error: { message?: string } | null) {
  const message = error?.message || "";
  return message.match(/Could not find the '([^']+)' column/)?.[1]
    || message.match(/column [^.]+\."?([^"\s]+)"? does not exist/)?.[1]
    || message.match(/column "?([^"\s]+)"? does not exist/)?.[1]
    || null;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function leadDay(value: string, now: Date) {
  return Math.max(1, Math.floor((startOfDay(now).getTime() - startOfDay(new Date(value)).getTime()) / 86_400_000) + 1);
}

function percentage(value: number, total: number) {
  return total ? Math.round(value / total * 100) : 0;
}

function displayOwner(...owners: Array<string | null | undefined>) {
  const value = owners
    .map((owner) => owner?.trim())
    .find((owner) => owner && !["null", "undefined", "未分配"].includes(owner.toLowerCase()));
  return value || "未分配";
}

export async function getLeakFollowStats(user: LeakStatsUser, limit = 200): Promise<LeakFollowStats> {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  const cacheKey = `${user.role_id}:${user.username}:${user.team_name || ""}:${safeLimit}`;
  const cached = leakStatsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = await getLeakFollowStatsUncached(user, safeLimit);
  leakStatsCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value });
  return value;
}

async function getLeakFollowStatsUncached(user: LeakStatsUser, safeLimit: number): Promise<LeakFollowStats> {
  const supabase = getSupabaseAdminClient();
  let reports = new Set<string>();
  if (user.role_id === "manager") reports = await getDirectReportUsernames(supabase, user.username, user.team_name);
  let customerColumns = [...CUSTOMER_COLUMNS];
  let customers: LeadCustomer[] = [];
  while (true) {
    const orderColumn = customerColumns.includes("lead_created_at") ? "lead_created_at" : "created_at";
    let customerQuery = supabase.from("customers").select(customerColumns.join(",")).order(orderColumn, { ascending: false }).limit(safeLimit);
    if (user.role_id === "sales") customerQuery = customerQuery.in("owner", [user.username, user.display_name]);
    if (user.role_id === "manager") customerQuery = customerQuery.in("owner", [user.username, user.display_name, ...reports]);
    const { data: rawCustomers, error } = await customerQuery;
    if (!error) {
      customers = rawCustomers as unknown as LeadCustomer[];
      break;
    }
    const missingColumn = missingSchemaColumn(error);
    if (!missingColumn || !customerColumns.includes(missingColumn)) throw error;
    customerColumns = customerColumns.filter((column) => column !== missingColumn);
  }
  const customerIds = customers.map((customer) => customer.id);
  let rawFollows: unknown[] = [];
  if (customerIds.length) {
    let followColumns = [...FOLLOW_COLUMNS];
    while (true) {
      const { data, error: followError } = await supabase
        .from("follow_records")
        .select(followColumns.join(","))
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(Math.min(5000, safeLimit * 30));
      if (!followError) {
        rawFollows = data || [];
        break;
      }
      const missingColumn = missingSchemaColumn(followError);
      if (!missingColumn || !followColumns.includes(missingColumn)) throw followError;
      followColumns = followColumns.filter((column) => column !== missingColumn);
    }
  }

  const followsByCustomer = new Map<string, LeadFollow[]>();
  (rawFollows as unknown as LeadFollow[]).forEach((follow) => followsByCustomer.set(follow.customer_id, [...(followsByCustomer.get(follow.customer_id) || []), follow]));
  const now = new Date();
  const today = startOfDay(now);
  const stats = customers.map((customer): LeakCustomerStat => {
    const created = customer.lead_created_at || customer.created_at;
    const day = leadDay(created, now);
    const follows = followsByCustomer.get(customer.id) || [];
    const todayFollows = follows.filter((follow) => new Date(follow.created_at) >= today);
    const validToday = todayFollows.filter((follow) => isValidFollowAttempt(follow.method || null, follow.result || null, follow.content || follow.note || null, follow.tags));
    const dayFollows = follows.filter((follow) => leadDay(created, new Date(follow.created_at)) === day);
    const validDayFollows = dayFollows.filter((follow) => isValidFollowAttempt(follow.method || null, follow.result || null, follow.content || follow.note || null, follow.tags));
    const classifications = follows.map(classifyStoredFollow);
    const effective = Boolean(customer.effective_contact_at) || ["effective", "converted"].includes(customer.lead_follow_status || "") || classifications.some((item) => item.effective);
    const exempt = Boolean(customer.no_need_full_follow) || ["invalid", "rejected"].includes(customer.lead_follow_status || "") || classifications.some((item) => item.exempt);
    const hours = validDayFollows.map((follow) => new Date(follow.created_at).getHours());
    return {
      customerId: customer.id, customerName: customer.name, phone: customer.phone, owner: displayOwner(customer.owner),
      teamName: customer.team_name || "未分组", leadCreatedAt: created, day, followCount: follows.length,
      validAttemptCount: validToday.length, remainingAttempts: Math.max(0, 8 - validToday.length),
      morningDone: hours.some((hour) => hour >= 9 && hour < 12), eveningDone: hours.some((hour) => hour >= 18 && hour < 21),
      effective, exempt, status: customer.lead_follow_status || "new",
      lastFollowAt: follows[0]?.created_at || customer.last_follow_at || null,
      lastFollowContent: follows[0]?.content || follows[0]?.note || customer.last_follow_summary || null,
      aiSuggestion: day >= 4 && !effective && !exempt
        ? "连续3天仍未有效跟出，建议主管检查执行记录后换人跟进；必要时转入再分配池。新销售应以重新核实需求和降低防备为开场。"
        : "",
    };
  });

  const todayLeads = stats.filter((item) => item.day === 1);
  const dayOneRequired = todayLeads.filter((item) => !item.effective && !item.exempt);
  const dayTwoThree = stats.filter((item) => [2, 3].includes(item.day) && !item.effective && !item.exempt);
  const owners = [...new Set(stats.map((item) => item.owner))];
  const ranking = owners.map((owner): OwnerLeakRanking => {
    const leads = stats.filter((item) => item.owner === owner);
    const dayOne = leads.filter((item) => item.day === 1 && !item.effective && !item.exempt);
    const later = leads.filter((item) => [2, 3].includes(item.day) && !item.effective && !item.exempt);
    const requiredAttempts = dayOne.length * 8 + later.length * 2;
    const actualAttempts = dayOne.reduce((sum, item) => sum + Math.min(8, item.validAttemptCount), 0)
      + later.reduce((sum, item) => sum + Number(item.morningDone) + Number(item.eveningDone), 0);
    return {
      owner, newLeadCount: leads.length, requiredAttempts, actualAttempts,
      leakCustomerCount: leads.filter((item) => (!item.effective && !item.exempt) && (item.day === 1 ? item.validAttemptCount < 8 : [2, 3].includes(item.day) ? !item.morningDone || !item.eveningDone : item.day >= 4)).length,
      effectiveCount: leads.filter((item) => item.effective).length,
      effectiveRate: percentage(leads.filter((item) => item.effective).length, leads.length),
      dayOneCompletionRate: percentage(dayOne.filter((item) => item.validAttemptCount >= 8).length, dayOne.length),
      dayTwoThreeCompletionRate: percentage(later.filter((item) => item.morningDone && item.eveningDone).length, later.length),
    };
  }).sort((a, b) => b.effectiveRate - a.effectiveRate || a.leakCustomerCount - b.leakCustomerCount);

  const dayFourReassign = stats.filter((item) => item.day >= 4 && !item.effective && !item.exempt);
  const dayFourIds = new Set(dayFourReassign.map((item) => item.customerId));
  await Promise.all(customers.filter((customer) => dayFourIds.has(customer.id) && !customer.change_owner_suggested_at).map((customer) =>
    supabase.from("customers").update({
      lead_follow_status: "need_reassign",
      change_owner_suggested_at: new Date().toISOString(),
      change_owner_reason: "连续3天仍未有效跟出且无有效豁免备注，建议主管换人跟进或转入再分配池。",
    }).eq("id", customer.id).then(({ error: updateError }) => {
      if (updateError) console.warn("[Leak follow stats] 写入换人建议失败：", updateError.message);
    }),
  ));

  return {
    meta: {
      generatedAt: now.toISOString(),
      scopeLabel: user.role_id === "admin" || user.role_id === "boss"
        ? "全部客户"
        : user.role_id === "manager"
          ? `本人和直属下属（${user.team_name || "未分组"}）`
          : "本人客户",
      processedCustomers: customers.length,
      limit: safeLimit,
      dayOneRequiredAttempts: 8,
      morningWindow: "09:00-12:00",
      eveningWindow: "18:00-21:00",
    },
    summary: {
      todayNewTotal: todayLeads.length,
      followedCustomers: todayLeads.filter((item) => item.validAttemptCount > 0 || item.effective || item.exempt).length,
      unfollowedCustomers: todayLeads.filter((item) => item.validAttemptCount === 0 && !item.effective && !item.exempt).length,
      dayOneRequired: dayOneRequired.length,
      dayOneCompleted: dayOneRequired.filter((item) => item.validAttemptCount >= 8).length,
      dayOneIncomplete: dayOneRequired.filter((item) => item.validAttemptCount < 8).length,
      effectiveCustomers: todayLeads.filter((item) => item.effective).length,
      effectiveRate: percentage(todayLeads.filter((item) => item.effective).length, todayLeads.length),
    },
    dayOneLeaks: dayOneRequired.filter((item) => item.validAttemptCount < 8),
    dayTwoThree,
    dayFourReassign,
    ranking,
  };
}

export function formatLeakFollowReport(stats: LeakFollowStats) {
  const list = (items: LeakCustomerStat[]) => items.length
    ? items.slice(0, 20).map((item, index) => `${index + 1}. ${item.customerName}｜${item.owner}｜第${item.day}天｜已跟${item.validAttemptCount}次`).join("\n")
    : "暂无";
  return [
    "【CRM 新数据漏跟统计】",
    `统计范围：${stats.meta.scopeLabel}｜生成时间：${new Date(stats.meta.generatedAt).toLocaleString("zh-CN", { hour12: false })}`,
    `今日新数据：${stats.summary.todayNewTotal}｜未开始：${stats.summary.unfollowedCustomers}｜有效跟出率：${stats.summary.effectiveRate}%`,
    "",
    `第一天未打满8遍（${stats.dayOneLeaks.length}）`,
    list(stats.dayOneLeaks),
    "",
    `第二/三天早晚未完成（${stats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).length}）`,
    list(stats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone)),
    "",
    `第四天建议换人（${stats.dayFourReassign.length}）`,
    list(stats.dayFourReassign),
  ].join("\n");
}
