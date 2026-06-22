import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const username = process.env.CRM_TEST_USERNAME || "admin";
const password = process.env.CRM_TEST_PASSWORD || "123456";
if (!url || !key) throw new Error("缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY");

const supabase = createClient(url, key, { auth: { persistSession: false } });
const id = `verify-${Date.now()}`;
const followId = `${id}-follow`;
const logId = `${id}-log`;

async function assertOk(label, promise) {
  const result = await promise;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  console.log(`${label}: OK`);
  return result.data;
}

try {
  const login = await assertOk("用户名密码登录", supabase.rpc("authenticate_crm_user", {
    login_username: username, login_password: password,
  }));
  if (!login?.length) throw new Error("用户名密码登录：账号或密码错误");
  await assertOk("新增客户", supabase.from("customers").insert({
    id, name: "Supabase验证客户", company: "数据库验证", phone: "13800000000",
    product: "个人信用贷", value: "¥ 100,000", stage: "新线索", owner: login[0].display_name,
    days: 0, level: "S", pool: "mine", lost_days: 0, inquiry_count: 1, tags: ["公积金"],
  }));
  await assertOk("编辑客户", supabase.from("customers").update({ stage: "资料收集", company: "数据库验证已更新" }).eq("id", id));
  await assertOk("提交跟进记录", supabase.from("follow_records").insert({ id: followId, customer_id: id, action: "跟进备注", note: "已预约面签", user_name: login[0].display_name }));
  await assertOk("保存操作日志", supabase.from("operation_logs").insert({
    id: logId, customer_id: id, customer_name: "Supabase验证客户", operator: login[0].display_name,
    action: "客户创建", reason: "自动验证新增客户",
  }));
  const persisted = await assertOk("刷新后重新读取", supabase.from("customers").select("id,company,stage").eq("id", id).single());
  if (persisted.company !== "数据库验证已更新" || persisted.stage !== "资料收集") throw new Error("刷新后数据不一致");
} finally {
  await supabase.from("customers").delete().eq("id", id);
  await supabase.from("operation_logs").delete().eq("id", logId);
}
