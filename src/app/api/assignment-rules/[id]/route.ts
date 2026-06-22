import { getCrmSessionUser } from "@/lib/crm-session";
import { canAssignToUsername } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

async function ruleInScope(id: string) {
  const user = await getCrmSessionUser();
  if (!user?.permissions.includes("customer.assign") || !["manager", "admin", "boss"].includes(user.role_id)) return { user, rule: null, allowed: false };
  const supabase = getSupabaseAdminClient();
  const { data: rule, error } = await supabase.from("assignment_rules").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  const allowed = Boolean(rule && (user.role_id !== "manager" || rule.team_name === (user.team_name || "未分组")));
  return { user, rule, allowed };
}

export async function PATCH(request: Request, context: RouteContext<"/api/assignment-rules/[id]">) {
  try {
    const { id } = await context.params;
    const scope = await ruleInScope(id);
    if (!scope.user || !scope.rule) return Response.json({ message: "规则不存在" }, { status: 404 });
    if (!scope.allowed) return Response.json({ message: "无权修改该规则" }, { status: 403 });
    const body = await request.json() as {
      name?: string; teamName?: string; source?: string; strategy?: string; assigneeUsernames?: string[];
      dailyLimit?: number; priority?: number; isActive?: boolean;
    };
    const supabase = getSupabaseAdminClient();
    const assignees = body.assigneeUsernames ? [...new Set(body.assigneeUsernames)] : scope.rule.assignee_usernames;
    if (!assignees.length) return Response.json({ message: "至少选择一位参与销售" }, { status: 400 });
    for (const username of assignees) {
      const access = await canAssignToUsername(supabase, scope.user, username);
      if (!access.allowed) return Response.json({ message: `无权把客户分配给 ${username}` }, { status: 403 });
    }
    const strategy = body.strategy || scope.rule.strategy;
    if (!["round_robin", "least_customers"].includes(strategy)) return Response.json({ message: "分配策略不正确" }, { status: 400 });
    const { data, error } = await supabase.from("assignment_rules").update({
      name: body.name?.trim() || scope.rule.name,
      team_name: scope.user.role_id === "manager" ? scope.user.team_name || "未分组" : body.teamName === undefined ? scope.rule.team_name : body.teamName.trim() || null,
      source: body.source === undefined ? scope.rule.source : body.source.trim() || null,
      strategy: strategy as "round_robin" | "least_customers",
      assignee_usernames: assignees,
      daily_limit: body.dailyLimit === undefined ? scope.rule.daily_limit : Math.max(0, Number(body.dailyLimit) || 0),
      priority: body.priority === undefined ? scope.rule.priority : Number(body.priority) || 100,
      is_active: body.isActive === undefined ? scope.rule.is_active : body.isActive,
    }).eq("id", id).select("*").single();
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ rule: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "更新自动分配规则失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext<"/api/assignment-rules/[id]">) {
  try {
    const { id } = await context.params;
    const scope = await ruleInScope(id);
    if (!scope.user || !scope.rule) return Response.json({ message: "规则不存在" }, { status: 404 });
    if (!scope.allowed) return Response.json({ message: "无权删除该规则" }, { status: 403 });
    const { error } = await getSupabaseAdminClient().from("assignment_rules").delete().eq("id", id);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "删除自动分配规则失败" }, { status: 500 });
  }
}
