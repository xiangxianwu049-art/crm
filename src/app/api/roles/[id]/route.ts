import { requirePermission } from "@/lib/supabase/server-admin";

export async function PATCH(request: Request, context: RouteContext<"/api/roles/[id]">) {
  try {
    const { supabase } = await requirePermission(request, "permission.manage");
    const { id } = await context.params;
    const { permissionIds } = await request.json() as { permissionIds?: string[] };
    if (!Array.isArray(permissionIds)) return Response.json({ message: "权限列表格式错误" }, { status: 400 });
    const { error: deleteError } = await supabase.from("role_permissions").delete().eq("role_id", id);
    if (deleteError) return Response.json({ message: deleteError.message }, { status: 400 });
    if (permissionIds.length) {
      const { error } = await supabase.from("role_permissions").insert(
        [...new Set(permissionIds)].map((permissionId) => ({ role_id: id, permission_id: permissionId })),
      );
      if (error) return Response.json({ message: error.message }, { status: 400 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "保存角色失败" }, { status: 403 });
  }
}
