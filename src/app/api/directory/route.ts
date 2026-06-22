import { getCrmSessionUser } from "@/lib/crm-session";
import { getSupabaseAdminClient } from "@/lib/supabase/server-admin";

function isMissingManagerColumn(error: { code?: string; message?: string } | null) {
  return error?.code === "42703" || Boolean(error?.message?.includes("manager_username"));
}

export async function GET() {
  try {
    const current = await getCrmSessionUser();
    if (!current || !["admin", "boss", "manager"].includes(current.role_id)) {
      return Response.json({ message: "无权读取员工与角色" }, { status: 403 });
    }
    const supabase = getSupabaseAdminClient();
    let users = await supabase
      .from("users")
      .select("id,username,display_name,role_id,team_name,manager_username,is_active,created_at")
      .order("created_at");
    let hierarchyReady = true;
    if (isMissingManagerColumn(users.error)) {
      hierarchyReady = false;
      const legacyUsers = await supabase
        .from("users")
        .select("id,username,display_name,role_id,team_name,is_active,created_at")
        .order("created_at");
      users = {
        ...legacyUsers,
        data: legacyUsers.data?.map((user) => ({ ...user, manager_username: null })) || null,
      } as typeof users;
    }
    const [roles, permissions, grants] = await Promise.all([
      supabase.from("roles").select("id,name").order("id"),
      supabase.from("permissions").select("id,name,description").order("id"),
      supabase.from("role_permissions").select("role_id,permission_id").order("role_id"),
    ]);
    const error = users.error || roles.error || permissions.error || grants.error;
    if (error) return Response.json({ message: error.message }, { status: 400 });
    const visibleUsers = current.role_id === "manager"
      ? (users.data || []).filter((user) => user.username === current.username
        || user.manager_username === current.username
        || (!hierarchyReady && user.role_id === "sales" && user.team_name === current.team_name))
      : users.data;
    return Response.json({
      users: visibleUsers,
      roles: roles.data,
      permissions: permissions.data,
      rolePermissions: grants.data,
      hierarchyReady,
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取目录失败" }, { status: 500 });
  }
}
