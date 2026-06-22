import { getCrmSessionUser } from "@/lib/crm-session";
import { canManageSourceChannel, channelVisibleToUser, isMissingSourceChannelsTable } from "@/lib/channel-sources-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export async function PATCH(request: Request, context: RouteContext<"/api/channel-sources/[id]">) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !canManageSourceChannel(user)) return Response.json({ message: "无权编辑渠道来源" }, { status: 403 });
    const { id } = await context.params;
    const supabase = getSupabaseAdminClient();
    const existing = await supabase.from("source_channels").select("*").eq("id", id).maybeSingle();
    if (isMissingSourceChannelsTable(existing.error)) return Response.json({ message: "渠道来源表尚未创建，请先执行 channel-sources.sql" }, { status: 503 });
    if (existing.error) return Response.json({ message: existing.error.message }, { status: 400 });
    if (!existing.data) return Response.json({ message: "渠道来源不存在" }, { status: 404 });
    if (!channelVisibleToUser(existing.data, user)) return Response.json({ message: "无权编辑该渠道来源" }, { status: 403 });

    const body = await request.json() as { name?: string; category?: string; teamName?: string; sortOrder?: number; remark?: string; isActive?: boolean };
    const changes = {
      name: body.name?.trim() || existing.data.name,
      category: body.category?.trim() || existing.data.category,
      team_name: user.role_id === "manager" ? existing.data.team_name : body.teamName === undefined ? existing.data.team_name : body.teamName.trim() || null,
      sort_order: body.sortOrder === undefined ? existing.data.sort_order : Number(body.sortOrder) || 100,
      remark: body.remark === undefined ? existing.data.remark : body.remark.trim() || null,
      is_active: body.isActive === undefined ? existing.data.is_active : body.isActive,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from("source_channels").update(changes).eq("id", id).select("*").single();
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ channel: data });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "编辑渠道来源失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext<"/api/channel-sources/[id]">) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !canManageSourceChannel(user)) return Response.json({ message: "无权删除渠道来源" }, { status: 403 });
    const { id } = await context.params;
    const supabase = getSupabaseAdminClient();
    const existing = await supabase.from("source_channels").select("*").eq("id", id).maybeSingle();
    if (isMissingSourceChannelsTable(existing.error)) return Response.json({ message: "渠道来源表尚未创建，请先执行 channel-sources.sql" }, { status: 503 });
    if (existing.error) return Response.json({ message: existing.error.message }, { status: 400 });
    if (!existing.data) return Response.json({ message: "渠道来源不存在" }, { status: 404 });
    if (!channelVisibleToUser(existing.data, user)) return Response.json({ message: "无权删除该渠道来源" }, { status: 403 });
    const { error } = await supabase.from("source_channels").delete().eq("id", id);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "删除渠道来源失败" }, { status: 500 });
  }
}
