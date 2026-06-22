import { getCrmSessionUser } from "@/lib/crm-session";
import { canManageSourceChannel, isMissingSourceChannelsTable, listSourceChannels } from "@/lib/channel-sources-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.view")) return Response.json({ message: "无权查看渠道来源" }, { status: 403 });
    const activeOnly = new URL(request.url).searchParams.get("active") === "1";
    return Response.json(await listSourceChannels(user, activeOnly));
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取渠道来源失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !canManageSourceChannel(user)) {
      return Response.json({ message: "无权新增渠道来源" }, { status: 403 });
    }
    const body = await request.json() as { name?: string; category?: string; teamName?: string; sortOrder?: number; remark?: string; isActive?: boolean };
    const name = body.name?.trim();
    if (!name) return Response.json({ message: "请填写渠道名称" }, { status: 400 });
    const supabase = getSupabaseAdminClient();
    const teamName = user.role_id === "manager" ? user.team_name || "未分组" : body.teamName?.trim() || null;
    const existing = await supabase.from("source_channels").select("id,name,team_name").eq("name", name);
    if (isMissingSourceChannelsTable(existing.error)) return Response.json({ message: "渠道来源表尚未创建，请先执行 channel-sources.sql" }, { status: 503 });
    if (existing.error) return Response.json({ message: existing.error.message }, { status: 400 });
    if ((existing.data || []).some((item) => (item.team_name || "") === (teamName || ""))) {
      return Response.json({ message: "同一团队范围内已存在相同渠道名称" }, { status: 400 });
    }
    const { data, error } = await supabase.from("source_channels").insert({
      name,
      category: body.category?.trim() || "未分类",
      team_name: teamName,
      sort_order: Number(body.sortOrder) || 100,
      remark: body.remark?.trim() || null,
      is_active: body.isActive !== false,
      created_by: user.username,
    }).select("*").single();
    if (isMissingSourceChannelsTable(error)) return Response.json({ message: "渠道来源表尚未创建，请先执行 channel-sources.sql" }, { status: 503 });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ channel: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "新增渠道来源失败" }, { status: 500 });
  }
}
