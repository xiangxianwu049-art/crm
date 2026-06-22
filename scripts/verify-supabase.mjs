import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const username = process.env.CRM_TEST_USERNAME || "admin";
const password = process.env.CRM_TEST_PASSWORD || "123456";
if (!url || !key) throw new Error("缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY");

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data: login, error: loginError } = await supabase.rpc("authenticate_crm_user", {
  login_username: username,
  login_password: password,
});
if (loginError || !login?.length) throw new Error(`测试账号登录失败：${loginError?.message || "账号或密码错误"}`);
console.log(`用户名登录: OK (${login[0].username})`);

for (const table of ["customers", "follow_records", "operation_logs", "users", "roles", "permissions", "role_permissions"]) {
  const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(`${table}: ${error.message}`);
  console.log(`${table}: OK (${count ?? 0} rows)`);
}
