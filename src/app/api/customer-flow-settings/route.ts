import { getCrmSessionUser } from "@/lib/crm-session";
import { flowScopeForUser, getCustomerFlowSettings, isMissingCustomerFlowTable } from "@/lib/customer-flow-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function canManage(user: NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>) {
  return user.permissions.includes("customer.assign") && ["manager", "admin", "boss"].includes(user.role_id);
}

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理客户流转规则" }, { status: 403 });
    return Response.json(await getCustomerFlowSettings(user));
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取客户流转规则失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理客户流转规则" }, { status: 403 });
    const body = await request.json() as {
      isActive?: boolean; autoOpenSeaEnabled?: boolean; inactiveDays?: number; lostContactDays?: number;
      autoReassignEnabled?: boolean; reassignAfterDays?: number;
    };
    const scope = flowScopeForUser(user);
    const { data, error } = await getSupabaseAdminClient().from("customer_flow_settings").upsert({
      scope_key: scope.scopeKey,
      team_name: scope.teamName,
      is_active: body.isActive !== false,
      auto_open_sea_enabled: body.autoOpenSeaEnabled !== false,
      inactive_days: Math.max(1, Number(body.inactiveDays) || 7),
      lost_contact_days: Math.max(1, Number(body.lostContactDays) || 30),
      auto_reassign_enabled: body.autoReassignEnabled === true,
      reassign_after_days: Math.max(1, Number(body.reassignAfterDays) || 4),
      updated_by: user.username,
      updated_at: new Date().toISOString(),
    }, { onConflict: "scope_key" }).select("*").single();
    if (isMissingCustomerFlowTable(error)) return Response.json({ message: "客户流转设置表尚未创建，请先执行 customer-flow-settings.sql" }, { status: 503 });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ settings: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "保存客户流转规则失败" }, { status: 500 });
  }
}
