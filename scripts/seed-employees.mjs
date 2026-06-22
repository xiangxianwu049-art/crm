import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRoleKey) throw new Error("缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY");

const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
const employees = [
  { displayName: "管理员", username: "admin", password: "123456", roleId: "admin", teamName: "管理层" },
  { displayName: "销售1", username: "sales01", password: "123456", roleId: "sales", teamName: "销售一部" },
  { displayName: "销售2", username: "sales02", password: "123456", roleId: "sales", teamName: "销售一部" },
  { displayName: "经理", username: "manager01", password: "123456", roleId: "manager", teamName: "销售一部" },
];

for (const employee of employees) {
  const { data: passwordHash, error: hashError } = await supabase.rpc("hash_crm_password", { raw_password: employee.password });
  if (hashError || !passwordHash) throw new Error(`${employee.username} 密码加密失败：${hashError?.message || "未知错误"}`);
  const { error } = await supabase.from("users").upsert({
    id: crypto.randomUUID(),
    username: employee.username,
    display_name: employee.displayName,
    role_id: employee.roleId,
    team_name: employee.teamName,
    is_active: true,
    password_hash: passwordHash,
  }, { onConflict: "username" });
  if (error) throw new Error(`${employee.username} 保存失败：${error.message}`);
  console.log(`${employee.displayName}: ${employee.username} / ${employee.password}`);
}
