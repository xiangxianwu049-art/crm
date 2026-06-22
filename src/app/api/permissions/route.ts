import { requirePermission } from "@/lib/supabase/server-admin";

export async function POST(request: Request) {
  try {
    const { supabase } = await requirePermission(request, "permission.manage");
    const body = await request.json() as { id?: string; name?: string; description?: string };
    const id = body.id?.trim().toLowerCase();
    if (!id || !/^[a-z][a-z0-9_.-]+$/.test(id) || !body.name?.trim()) {
      return Response.json({ message: "权限编码或名称不正确" }, { status: 400 });
    }
    const { error } = await supabase.from("permissions").insert({
      id, name: body.name.trim(), description: body.description?.trim() || null,
    });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "创建权限失败" }, { status: 403 });
  }
}
