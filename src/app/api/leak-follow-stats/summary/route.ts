import { getCrmSessionUser } from "@/lib/crm-session";
import { getLeakFollowStats } from "@/lib/leak-follow-stats";

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权查看漏跟统计" }, { status: 403 });
    const stats = await getLeakFollowStats(user, 200);
    return Response.json({
      total: stats.dayOneLeaks.length
        + stats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).length
        + stats.dayFourReassign.length,
      dayOne: stats.dayOneLeaks.length,
      dayTwoThree: stats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).length,
      dayFour: stats.dayFourReassign.length,
      generatedAt: stats.meta.generatedAt,
      scopeLabel: stats.meta.scopeLabel,
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取漏跟统计汇总失败" }, { status: 500 });
  }
}
