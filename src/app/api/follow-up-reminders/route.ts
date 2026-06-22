import { getCrmSessionUser } from "@/lib/crm-session";
import { getFollowUpRemindersForUser } from "@/lib/follow-up-reminders";

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权查看跟进提醒" }, { status: 403 });
    const reminders = await getFollowUpRemindersForUser(user);
    return Response.json(reminders);
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取跟进提醒失败" }, { status: 500 });
  }
}
