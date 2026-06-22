import { getCrmSessionUser } from "../crm-session";
import { getSupabaseAdminClient } from "./server-client";

export { getSupabaseAdminClient } from "./server-client";

export async function requireAdmin(_request: Request) {
  void _request;
  const supabase = getSupabaseAdminClient();
  const profile = await getCrmSessionUser();
  if (!profile || !["admin", "boss"].includes(profile.role_id)) throw new Error("仅管理员可以执行该操作");
  return { supabase, user: { id: profile.id }, profile };
}

export async function requirePermission(_request: Request, permissionId: string) {
  void _request;
  const supabase = getSupabaseAdminClient();
  const profile = await getCrmSessionUser();
  if (!profile) throw new Error("未登录或账号已停用");
  if (!profile.permissions.includes(permissionId)) throw new Error(`缺少权限：${permissionId}`);
  return { supabase, user: { id: profile.id }, profile };
}
