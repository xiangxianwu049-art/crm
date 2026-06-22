import { getCrmSessionUser } from "@/lib/crm-session";
import { getFollowUpRemindersForUser } from "@/lib/follow-up-reminders";
import { getLeakFollowStats } from "@/lib/leak-follow-stats";
import { getDirectReportUsernames, isCustomerVisibleToUser } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function uniqueCount(ids: Array<string | null | undefined>) {
  return new Set(ids.filter(Boolean)).size;
}

type RiskCustomer = {
  customerId: string;
  customerName: string;
  owner: string;
  stage: string;
  reason: string;
  priority: number;
  href: string;
};

type NewLeadAlert = {
  id: string;
  name: string;
  phone: string;
  source: string | null;
  owner: string | null;
  team_name: string | null;
  product: string;
  pool: string;
  stage: string;
  last_follow_at: string | null;
  last_follow_summary: string | null;
  lead_follow_status: string | null;
  created_at: string;
};

async function getNewLeadAlerts(user: Awaited<ReturnType<typeof getCrmSessionUser>>) {
  if (!user?.permissions.includes("customer.view")) return [];
  const supabase = getSupabaseAdminClient();
  const since = new Date();
  since.setDate(since.getDate() - 1);
  const { data, error } = await supabase
    .from("customers")
    .select("id,name,phone,source,owner,team_name,product,pool,stage,last_follow_at,last_follow_summary,lead_follow_status,created_at")
    .gte("created_at", since.toISOString())
    .eq("stage", "新线索")
    .neq("pool", "openSea")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return [];
  const reports = user.role_id === "manager" ? await getDirectReportUsernames(supabase, user.username, user.team_name) : new Set<string>();
  return (data as NewLeadAlert[])
    .filter((customer) => isCustomerVisibleToUser(customer, user, reports, { includeTeamReassign: true }))
    .filter((customer) => {
      const status = customer.lead_follow_status || "";
      return ["", "new", "uncontacted"].includes(status) && !customer.last_follow_at && !customer.last_follow_summary;
    })
    .slice(0, 8)
    .map((customer) => ({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      source: customer.source,
      owner: customer.owner,
      product: customer.product,
    }));
}

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权查看提醒汇总" }, { status: 403 });

    const [followup, leakStats, newLeadAlerts] = await Promise.all([
      getFollowUpRemindersForUser(user),
      getLeakFollowStats(user, 200),
      getNewLeadAlerts(user),
    ]);
    const followupIds = [
      ...followup.today,
      ...followup.overdue,
      ...followup.inactiveThreeDays,
    ].map((item) => item.customerId);
    const leakCustomers = [
      ...leakStats.dayOneLeaks,
      ...leakStats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone),
      ...leakStats.dayFourReassign,
    ];
    const leakIds = leakCustomers.map((item) => item.customerId);
    const riskMap = new Map<string, RiskCustomer>();
    followup.overdue.forEach((item) => riskMap.set(item.customerId, {
      customerId: item.customerId,
      customerName: item.customerName,
      owner: item.owner,
      stage: item.stage,
      reason: item.overdueDays ? `计划跟进已超时 ${item.overdueDays} 天` : "计划跟进已超时",
      priority: 90 + item.overdueDays,
      href: `/customers/${item.customerId}`,
    }));
    followup.inactiveThreeDays.forEach((item) => {
      if (!riskMap.has(item.customerId)) riskMap.set(item.customerId, {
        customerId: item.customerId,
        customerName: item.customerName,
        owner: item.owner,
        stage: item.stage,
        reason: "达到长期未跟进提醒规则",
        priority: 75,
        href: `/customers/${item.customerId}`,
      });
    });
    leakStats.dayFourReassign.forEach((item) => riskMap.set(item.customerId, {
      customerId: item.customerId,
      customerName: item.customerName,
      owner: item.owner,
      stage: item.status,
      reason: "新数据第4天仍未有效跟出，建议主管换人",
      priority: 100,
      href: `/customers/${item.customerId}`,
    }));
    leakStats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).forEach((item) => {
      if (!riskMap.has(item.customerId)) riskMap.set(item.customerId, {
        customerId: item.customerId,
        customerName: item.customerName,
        owner: item.owner,
        stage: item.status,
        reason: `第${item.day}天早晚跟进未完成`,
        priority: 85,
        href: `/customers/${item.customerId}`,
      });
    });
    leakStats.dayOneLeaks.forEach((item) => {
      if (!riskMap.has(item.customerId)) riskMap.set(item.customerId, {
        customerId: item.customerId,
        customerName: item.customerName,
        owner: item.owner,
        stage: item.status,
        reason: `首日有效尝试还差 ${item.remainingAttempts} 次`,
        priority: 70,
        href: `/customers/${item.customerId}`,
      });
    });
    return Response.json({
      total: uniqueCount([...followupIds, ...leakIds]),
      followupCount: uniqueCount(followupIds),
      leakCount: uniqueCount(leakIds),
      today: followup.today.length,
      overdue: followup.overdue.length,
      inactiveThreeDays: followup.inactiveThreeDays.length,
      leakDayOne: leakStats.dayOneLeaks.length,
      leakDayTwoThree: leakStats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).length,
      leakDayFour: leakStats.dayFourReassign.length,
      generatedAt: leakStats.meta.generatedAt,
      scopeLabel: leakStats.meta.scopeLabel,
      newLeadAlerts,
      highRiskCustomers: [...riskMap.values()].sort((a, b) => b.priority - a.priority).slice(0, 8),
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取提醒汇总失败" }, { status: 500 });
  }
}
