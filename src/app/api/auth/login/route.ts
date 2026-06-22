import { setCrmSession } from "@/lib/crm-session";
import { getSupabaseAdminClient } from "@/lib/supabase/server-admin";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { username?: string; password?: string };
    const username = body.username?.trim().toLowerCase();
    if (!username || !body.password) return Response.json({ message: "请输入账号和密码" }, { status: 400 });
    const { data, error } = await getSupabaseAdminClient().rpc("authenticate_crm_user", {
      login_username: username,
      login_password: body.password,
    });
    if (error) {
      console.error("[CRM login] authenticate_crm_user failed", error);
      return Response.json({ message: `登录服务异常：${error.message}` }, { status: 500 });
    }
    const profile = data?.[0];
    if (!profile) return Response.json({ message: "账号或密码错误，或账号已停用" }, { status: 401 });
    await setCrmSession(profile.id);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "登录失败" }, { status: 500 });
  }
}
