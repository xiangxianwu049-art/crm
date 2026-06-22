import { getCrmSessionUser } from "@/lib/crm-session";
import { getReminderSettings, isMissingReminderSettingsTable, reminderScopeForUser } from "@/lib/reminder-settings-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function canManage(user: NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>) {
  return user.permissions.includes("followup.view") && ["manager", "admin", "boss"].includes(user.role_id);
}

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理提醒设置" }, { status: 403 });
    return Response.json(await getReminderSettings(user));
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取提醒设置失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理提醒设置" }, { status: 403 });
    const body = await request.json() as {
      isActive?: boolean; todayFollowEnabled?: boolean; overdueEnabled?: boolean; inactiveEnabled?: boolean;
      inactiveDays?: number; feishuFollowupEnabled?: boolean; feishuLeakEnabled?: boolean;
      morningPushTime?: string; eveningPushTime?: string; nightPushTime?: string;
    };
    const scope = reminderScopeForUser(user);
    const { data, error } = await getSupabaseAdminClient().from("reminder_settings").upsert({
      scope_key: scope.scopeKey,
      team_name: scope.teamName,
      is_active: body.isActive !== false,
      today_follow_enabled: body.todayFollowEnabled !== false,
      overdue_enabled: body.overdueEnabled !== false,
      inactive_enabled: body.inactiveEnabled !== false,
      inactive_days: Math.max(1, Number(body.inactiveDays) || 3),
      feishu_followup_enabled: body.feishuFollowupEnabled !== false,
      feishu_leak_enabled: body.feishuLeakEnabled !== false,
      morning_push_time: body.morningPushTime || "10:30",
      evening_push_time: body.eveningPushTime || "17:30",
      night_push_time: body.nightPushTime || "20:30",
      updated_by: user.username,
      updated_at: new Date().toISOString(),
    }, { onConflict: "scope_key" }).select("*").single();
    if (isMissingReminderSettingsTable(error)) return Response.json({ message: "提醒设置表尚未创建，请先执行 reminder-settings.sql" }, { status: 503 });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ settings: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "保存提醒设置失败" }, { status: 500 });
  }
}
