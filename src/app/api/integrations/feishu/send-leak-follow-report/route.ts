import { getCrmSessionUser } from "@/lib/crm-session";
import { getFeishuBotDeliverySettings } from "@/lib/feishu-bot-settings-server";
import { formatLeakFollowReport, getLeakFollowStats } from "@/lib/leak-follow-stats";
import { sendFeishuBotMessage } from "@/lib/integrations/feishu";
import { getReminderSettings } from "@/lib/reminder-settings-server";

export async function POST() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权推送漏跟统计" }, { status: 403 });
    const { settings } = await getReminderSettings(user);
    if (!settings.is_active || !settings.feishu_leak_enabled) {
      return Response.json({ ok: false, skipped: true, message: "漏跟统计飞书推送已关闭" });
    }
    const bot = await getFeishuBotDeliverySettings();
    if (bot.source === "database" && !bot.settings.leak_enabled) {
      return Response.json({ ok: false, skipped: true, message: "飞书机器人漏跟统计已关闭" });
    }
    const stats = await getLeakFollowStats(user, 200);
    const result = await sendFeishuBotMessage(formatLeakFollowReport(stats));
    return Response.json(result);
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "推送漏跟统计失败" }, { status: 500 });
  }
}
