import { getCrmSessionUser } from "@/lib/crm-session";
import { isMissingManagerUsername } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign")) return Response.json({ message: "无权读取可分配员工" }, { status: 403 });
    const supabase = getSupabaseAdminClient();
    let result = await supabase
      .from("users")
      .select("id,username,display_name,team_name,role_id,manager_username")
      .eq("is_active", true)
      .in("role_id", ["sales", "manager"])
      .order("username");
    let hierarchyReady = true;
    if (isMissingManagerUsername(result.error)) {
      hierarchyReady = false;
      const legacy = await supabase.from("users").select("id,username,display_name,team_name,role_id").eq("is_active", true).in("role_id", ["sales", "manager"]).order("username");
      result = { ...legacy, data: legacy.data?.map((person) => ({ ...person, manager_username: null })) || null } as typeof result;
    }
    const { data, error } = result;
    if (error) return Response.json({ message: error.message }, { status: 400 });
    const users = user.role_id === "manager"
      ? data.filter((person) => person.username === user.username
        || person.manager_username === user.username
        || (!hierarchyReady && person.team_name === user.team_name && person.role_id === "sales"))
      : data;
    return Response.json({ users, hierarchyReady });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取可分配员工失败" }, { status: 500 });
  }
}
