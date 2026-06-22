import { requirePermission } from "@/lib/supabase/server-admin";

export async function PATCH(request: Request, context: RouteContext<"/api/permissions/[id]">) {
  try {
    const { supabase } = await requirePermission(request, "permission.manage");
    const { id } = await context.params;
    const body = await request.json() as { name?: string; description?: string };
    if (!body.name?.trim()) return Response.json({ message: "权限名称不能为空" }, { status: 400 });
    const { error } = await supabase.from("permissions").update({
      name: body.name.trim(), description: body.description?.trim() || null,
    }).eq("id", id);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "编辑权限失败" }, { status: 403 });
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/permissions/[id]">) {
  try {
    const { supabase } = await requirePermission(request, "permission.manage");
    const { id } = await context.params;
    if (id === "permission.manage") return Response.json({ message: "不能删除权限管理权限" }, { status: 400 });
    const { error } = await supabase.from("permissions").delete().eq("id", id);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "删除权限失败" }, { status: 403 });
  }
}
