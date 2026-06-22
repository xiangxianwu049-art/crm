import "server-only";

import { canAssignToUsername } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

type AssignmentUser = {
  username: string;
  display_name: string;
  role_id: string;
  team_name: string | null;
};

type AssignmentRule = {
  id: string;
  name: string;
  team_name: string | null;
  source: string | null;
  strategy: "round_robin" | "least_customers";
  assignee_usernames: string[];
  daily_limit: number;
  priority: number;
  last_assignee_username: string | null;
};

export type AssignmentLead = {
  source: string | null;
  teamName: string | null;
};

export type AutomaticAssignment = {
  owner: string;
  ownerId: string;
  teamName: string | null;
  ruleId: string;
  ruleName: string;
  reason: string;
};

function isMissingAssignmentTables(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("assignment_rules"))
    || Boolean(error?.message?.includes("assignment_logs"));
}

function matchesRule(rule: AssignmentRule, lead: AssignmentLead) {
  const teamMatches = !rule.team_name || rule.team_name === lead.teamName;
  const sourceMatches = !rule.source || rule.source === lead.source;
  return teamMatches && sourceMatches;
}

export async function planAutomaticAssignments(user: AssignmentUser, leads: AssignmentLead[]) {
  if (!leads.length || !["manager", "admin", "boss"].includes(user.role_id)) return leads.map(() => null);
  const supabase = getSupabaseAdminClient();
  const rulesResult = await supabase
    .from("assignment_rules")
    .select("*")
    .eq("is_active", true)
    .order("priority", { ascending: false })
    .order("created_at", { ascending: true });
  if (isMissingAssignmentTables(rulesResult.error)) {
    console.warn("[Auto assignment] assignment_rules 尚未创建，沿用待分配池逻辑。");
    return leads.map(() => null);
  }
  if (rulesResult.error) throw rulesResult.error;
  const rules = (rulesResult.data || []) as AssignmentRule[];
  if (!rules.length) return leads.map(() => null);

  const usernames = [...new Set(rules.flatMap((rule) => rule.assignee_usernames || []))];
  const { data: employees, error: employeeError } = usernames.length
    ? await supabase.from("users").select("id,username,display_name,team_name,role_id,is_active").in("username", usernames).eq("is_active", true)
    : { data: [], error: null };
  if (employeeError) throw employeeError;
  const allowedEmployees = new Map<string, NonNullable<typeof employees>[number]>();
  for (const employee of employees || []) {
    const access = await canAssignToUsername(supabase, user, employee.username);
    if (access.allowed) allowedEmployees.set(employee.username, employee);
  }

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [dailyResult, customerResult] = await Promise.all([
    supabase.from("assignment_logs").select("assigned_to").gte("created_at", start.toISOString()),
    supabase.from("customers").select("owner").in("owner", usernames.length ? usernames : ["__none__"]),
  ]);
  if (dailyResult.error && !isMissingAssignmentTables(dailyResult.error)) throw dailyResult.error;
  if (customerResult.error) throw customerResult.error;
  const dailyCounts = new Map<string, number>();
  const customerCounts = new Map<string, number>();
  for (const log of dailyResult.data || []) dailyCounts.set(log.assigned_to, (dailyCounts.get(log.assigned_to) || 0) + 1);
  for (const customer of customerResult.data || []) {
    if (customer.owner) customerCounts.set(customer.owner, (customerCounts.get(customer.owner) || 0) + 1);
  }

  const lastByRule = new Map(rules.map((rule) => [rule.id, rule.last_assignee_username]));
  const planned = leads.map((lead): AutomaticAssignment | null => {
    const rule = rules.find((candidate) => matchesRule(candidate, lead));
    if (!rule) return null;
    const candidates = rule.assignee_usernames
      .map((username) => allowedEmployees.get(username))
      .filter((employee): employee is NonNullable<typeof employee> => Boolean(employee))
      .filter((employee) => rule.daily_limit <= 0 || (dailyCounts.get(employee.username) || 0) < rule.daily_limit);
    if (!candidates.length) return null;

    let selected = candidates[0];
    if (rule.strategy === "least_customers") {
      selected = [...candidates].sort((a, b) =>
        (customerCounts.get(a.username) || 0) - (customerCounts.get(b.username) || 0)
        || (dailyCounts.get(a.username) || 0) - (dailyCounts.get(b.username) || 0),
      )[0];
    } else {
      const last = lastByRule.get(rule.id);
      const lastIndex = candidates.findIndex((candidate) => candidate.username === last);
      selected = candidates[(lastIndex + 1) % candidates.length];
    }
    lastByRule.set(rule.id, selected.username);
    dailyCounts.set(selected.username, (dailyCounts.get(selected.username) || 0) + 1);
    customerCounts.set(selected.username, (customerCounts.get(selected.username) || 0) + 1);
    return {
      owner: selected.username,
      ownerId: selected.id,
      teamName: selected.team_name,
      ruleId: rule.id,
      ruleName: rule.name,
      reason: `${rule.name} · ${rule.strategy === "round_robin" ? "顺序轮询" : "最少客户优先"}`,
    };
  });

  await Promise.all([...lastByRule.entries()].map(([id, username]) =>
    supabase.from("assignment_rules").update({ last_assignee_username: username }).eq("id", id),
  ));
  return planned;
}

export async function recordAutomaticAssignments(
  assignments: Array<{ assignment: AutomaticAssignment; customerId: string; customerName: string }>,
) {
  if (!assignments.length) return;
  const { error } = await getSupabaseAdminClient().from("assignment_logs").insert(assignments.map(({ assignment, customerId, customerName }) => ({
    id: crypto.randomUUID(),
    rule_id: assignment.ruleId,
    customer_id: customerId,
    customer_name: customerName,
    assigned_to: assignment.owner,
    reason: assignment.reason,
  })));
  if (error) console.warn("[Auto assignment] 自动分配日志写入失败：", error.message);
}
