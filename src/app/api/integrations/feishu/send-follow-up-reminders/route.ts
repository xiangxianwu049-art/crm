import { getCrmSessionUser } from "@/lib/crm-session";
import { getFeishuBotDeliverySettings } from "@/lib/feishu-bot-settings-server";
import { formatFollowUpReminders, getFollowUpRemindersForUser } from "@/lib/follow-up-reminders";
import { sendFeishuBotMessage } from "@/lib/integrations/feishu";
import { getReminderSettings } from "@/lib/reminder-settings-server";

export async function POST() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权推送跟进提醒" }, { status: 403 });
    const { settings } = await getReminderSettings(user);
    if (!settings.is_active || !settings.feishu_followup_enabled) {
      return Response.json({ ok: false, skipped: true, message: "跟进提醒飞书推送已关闭" });
    }
    const bot = await getFeishuBotDeliverySettings();
    if (bot.source === "database" && !bot.settings.followup_enabled) {
      return Response.json({ ok: false, skipped: true, message: "飞书机器人跟进提醒已关闭" });
    }
    const reminders = await getFollowUpRemindersForUser(user);
    const result = await sendFeishuBotMessage(formatFollowUpReminders(reminders));
    return Response.json({ ...result, reminders });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "推送跟进提醒失败" }, { status: 500 });
  }
}
