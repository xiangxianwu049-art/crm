import { getCrmSessionUser } from "@/lib/crm-session";
import { defaultFeishuBotSettings, getFeishuBotSettingsSafe, isMissingFeishuBotSettingsTable } from "@/lib/feishu-bot-settings-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function canManage(user: NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>) {
  return ["admin", "boss"].includes(user.role_id);
}

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理飞书机器人" }, { status: 403 });
    return Response.json(await getFeishuBotSettingsSafe());
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取飞书机器人配置失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user || !canManage(user)) return Response.json({ message: "无权管理飞书机器人" }, { status: 403 });
    const body = await request.json() as {
      botName?: string;
      botType?: string;
      webhookUrl?: string;
      secret?: string;
      messageKeyword?: string;
      isActive?: boolean;
      followupEnabled?: boolean;
      leakEnabled?: boolean;
    };
    const current = await getSupabaseAdminClient()
      .from("feishu_bot_settings")
      .select("webhook_url,secret")
      .eq("id", "default")
      .maybeSingle();
    if (isMissingFeishuBotSettingsTable(current.error)) return Response.json({ message: "飞书机器人配置表尚未创建，请先执行 feishu-bot-settings.sql" }, { status: 503 });
    if (current.error) return Response.json({ message: current.error.message }, { status: 400 });

    const { data, error } = await getSupabaseAdminClient().from("feishu_bot_settings").upsert({
      id: "default",
      bot_name: body.botName?.trim() || defaultFeishuBotSettings.bot_name,
      bot_type: body.botType?.trim() || defaultFeishuBotSettings.bot_type,
      webhook_url: body.webhookUrl?.trim() || current.data?.webhook_url || null,
      secret: body.secret?.trim() || current.data?.secret || null,
      message_keyword: body.messageKeyword?.trim() || defaultFeishuBotSettings.message_keyword,
      is_active: body.isActive !== false,
      followup_enabled: body.followupEnabled !== false,
      leak_enabled: body.leakEnabled !== false,
      updated_by: user.username,
      updated_at: new Date().toISOString(),
    }, { onConflict: "id" }).select("*").single();
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({
      settings: {
        id: data.id,
        bot_name: data.bot_name,
        bot_type: data.bot_type,
        message_keyword: data.message_keyword,
        is_active: data.is_active,
        followup_enabled: data.followup_enabled,
        leak_enabled: data.leak_enabled,
        updated_by: data.updated_by,
        created_at: data.created_at,
        updated_at: data.updated_at,
        webhook_configured: Boolean(data.webhook_url),
        secret_configured: Boolean(data.secret),
      },
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "保存飞书机器人配置失败" }, { status: 500 });
  }
}
