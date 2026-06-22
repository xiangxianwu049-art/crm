import { getCrmSessionUser } from "@/lib/crm-session";
import { getLeakFollowStats } from "@/lib/leak-follow-stats";

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权查看漏跟客户" }, { status: 403 });
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get("limit") || "200");
    const day = Number(params.get("day") || "0");
    const owner = params.get("owner")?.trim();
    const team = params.get("team")?.trim();
    const status = params.get("status")?.trim();
    const stats = await getLeakFollowStats(user, limit);
    const all = [...stats.dayOneLeaks, ...stats.dayTwoThree, ...stats.dayFourReassign];
    const unique = [...new Map(all.map((item) => [item.customerId, item])).values()]
      .filter((item) => !day || item.day === day)
      .filter((item) => !owner || item.owner === owner)
      .filter((item) => !team || item.teamName === team)
      .filter((item) => !status || item.status === status)
      .slice(0, Math.min(Math.max(limit, 1), 200));
    return Response.json({ customers: unique });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取漏跟客户失败" }, { status: 500 });
  }
}
