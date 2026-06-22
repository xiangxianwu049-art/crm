import { getCrmSessionUser } from "@/lib/crm-session";
import { getLeakFollowStats } from "@/lib/leak-follow-stats";

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    if (!user.permissions.includes("followup.view")) return Response.json({ message: "无权查看漏跟统计" }, { status: 403 });
    const limit = Number(new URL(request.url).searchParams.get("limit") || "200");
    return Response.json(await getLeakFollowStats(user, limit));
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取漏跟统计失败" }, { status: 500 });
  }
}
