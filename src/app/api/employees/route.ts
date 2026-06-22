import { requirePermission } from "@/lib/supabase/server-admin";

export async function POST(request: Request) {
  try {
    const { supabase, profile: user } = await requirePermission(request, "employee.manage");
    const body = await request.json() as {
      displayName?: string; username?: string; password?: string; teamName?: string; roleId?: string; managerUsername?: string;
    };
    const username = body.username?.trim().toLowerCase();
    if (!body.displayName?.trim() || !username || !body.password || !body.teamName?.trim() || !body.roleId) {
      return Response.json({ message: "员工资料不完整" }, { status: 400 });
    }
    if (user.role_id === "manager" && body.roleId !== "sales") {
      return Response.json({ message: "销售主管只能新增自己的直属销售员" }, { status: 403 });
    }
    if (body.password.length < 6) return Response.json({ message: "密码至少需要6位" }, { status: 400 });
    const { data: role, error: roleError } = await supabase.from("roles").select("id").eq("id", body.roleId).maybeSingle();
    if (roleError || !role) return Response.json({ message: "所选角色不存在" }, { status: 400 });
    const managerUsername = user.role_id === "manager"
      ? user.username
      : body.managerUsername?.trim().toLowerCase() || null;
    if (body.roleId !== "admin" && !managerUsername) return Response.json({ message: "请选择直属主管" }, { status: 400 });
    if (managerUsername === username) return Response.json({ message: "直属主管不能是员工本人" }, { status: 400 });
    if (managerUsername) {
      const allowedManagerRoles = body.roleId === "sales" ? ["manager", "admin"] : ["admin"];
      const { data: manager } = await supabase.from("users").select("username,role_id,is_active").eq("username", managerUsername).maybeSingle();
      if (!manager?.is_active || !allowedManagerRoles.includes(manager.role_id)) {
        return Response.json({ message: body.roleId === "sales" ? "销售员直属主管必须是销售主管或管理员" : "销售主管直属主管必须是管理员" }, { status: 400 });
      }
    }
    const teamName = user.role_id === "manager" ? user.team_name || body.teamName.trim() : body.teamName.trim();
    const { data: passwordHash, error: hashError } = await supabase.rpc("hash_crm_password", { raw_password: body.password });
    if (hashError || !passwordHash) return Response.json({ message: hashError?.message || "密码加密失败" }, { status: 400 });

    const id = crypto.randomUUID();
    const { error: profileError } = await supabase.from("users").insert({
      id,
      username,
      display_name: body.displayName.trim(),
      role_id: body.roleId,
      team_name: teamName,
      manager_username: managerUsername,
      is_active: true,
      password_hash: passwordHash,
    });
    if (profileError) return Response.json({ message: profileError.message }, { status: 400 });
    return Response.json({ ok: true, id, username });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "新增员工失败" }, { status: 403 });
  }
}
