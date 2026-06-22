import { getCrmSessionUser } from "@/lib/crm-session";
import { canAssignToUsername, getDirectReportUsernames } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function tableMissing(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205" || error?.code === "42P01" || Boolean(error?.message?.includes("assignment_"));
}

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !["manager", "admin", "boss"].includes(user.role_id)) {
      return Response.json({ message: "无权管理自动分配规则" }, { status: 403 });
    }
    const supabase = getSupabaseAdminClient();
    let rulesQuery = supabase.from("assignment_rules").select("*").order("priority", { ascending: false }).order("created_at");
    if (user.role_id === "manager") rulesQuery = rulesQuery.eq("team_name", user.team_name || "未分组");
    const rules = await rulesQuery;
    if (tableMissing(rules.error)) return Response.json({ rules: [], logs: [], tableReady: false });
    if (rules.error) return Response.json({ message: rules.error.message }, { status: 400 });

    let allowed = new Set<string>();
    if (user.role_id === "manager") {
      allowed = await getDirectReportUsernames(supabase, user.username, user.team_name);
      allowed.add(user.username);
    }
    const logs = await supabase.from("assignment_logs").select("*").order("created_at", { ascending: false }).limit(30);
    if (logs.error && !tableMissing(logs.error)) return Response.json({ message: logs.error.message }, { status: 400 });
    return Response.json({
      rules: rules.data || [],
      logs: user.role_id === "manager" ? (logs.data || []).filter((log) => allowed.has(log.assigned_to)) : logs.data || [],
      tableReady: true,
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取自动分配规则失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !["manager", "admin", "boss"].includes(user.role_id)) {
      return Response.json({ message: "无权创建自动分配规则" }, { status: 403 });
    }
    const body = await request.json() as {
      name?: string; teamName?: string; source?: string; strategy?: string; assigneeUsernames?: string[];
      dailyLimit?: number; priority?: number; isActive?: boolean;
    };
    const assignees = [...new Set(body.assigneeUsernames || [])];
    if (!body.name?.trim() || !assignees.length) return Response.json({ message: "请填写规则名称并选择参与销售" }, { status: 400 });
    if (!["round_robin", "least_customers"].includes(body.strategy || "")) return Response.json({ message: "分配策略不正确" }, { status: 400 });
    const supabase = getSupabaseAdminClient();
    for (const username of assignees) {
      const access = await canAssignToUsername(supabase, user, username);
      if (!access.allowed) return Response.json({ message: `无权把客户分配给 ${username}` }, { status: 403 });
    }
    const { data, error } = await supabase.from("assignment_rules").insert({
      name: body.name.trim(),
      team_name: user.role_id === "manager" ? user.team_name || "未分组" : body.teamName?.trim() || null,
      source: body.source?.trim() || null,
      strategy: body.strategy as "round_robin" | "least_customers",
      assignee_usernames: assignees,
      daily_limit: Math.max(0, Number(body.dailyLimit) || 0),
      priority: Number(body.priority) || 100,
      is_active: body.isActive !== false,
      created_by: user.username,
    }).select("*").single();
    if (tableMissing(error)) return Response.json({ message: "自动分配数据表尚未创建，请先执行 automatic-customer-assignment.sql" }, { status: 503 });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ rule: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "创建自动分配规则失败" }, { status: 500 });
  }
}
