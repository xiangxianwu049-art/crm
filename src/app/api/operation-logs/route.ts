import { getCrmSessionUser } from "@/lib/crm-session";
import { getDirectReportUsernames } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.from("operation_logs").select("*").order("created_at", { ascending: false });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    if (user.role_id === "admin" || user.role_id === "boss") return Response.json({ logs: data });
    const { data: visibleCustomers } = await supabase.from("customers").select("id,owner,pool,team_name");
    let reportUsernames = new Set<string>();
    if (user.role_id === "manager") {
      reportUsernames = await getDirectReportUsernames(supabase, user.username, user.team_name);
    }
    const ids = new Set((visibleCustomers || []).filter((customer) =>
      [user.display_name, user.username].includes(customer.owner || "")
      || (user.role_id === "manager" && Boolean(customer.owner && reportUsernames.has(customer.owner)))
      || (user.role_id === "manager" && customer.pool === "reassign" && (customer.team_name || "未分组") === (user.team_name || "未分组"))
      || customer.pool === "openSea",
    ).map((customer) => customer.id));
    const logs = data.filter((log) => Boolean(log.customer_id && ids.has(log.customer_id)));
    return Response.json({ logs });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取日志失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    const body = await request.json() as { customerId?: string; customerName?: string; action?: string; reason?: string };
    if (!body.customerName || !body.action) return Response.json({ message: "日志资料不完整" }, { status: 400 });
    const { error } = await getSupabaseAdminClient().from("operation_logs").insert({
      id: crypto.randomUUID(), customer_id: body.customerId || null, customer_name: body.customerName,
      operator: user.display_name || user.username, action: body.action, reason: body.reason || null,
    });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "写入日志失败" }, { status: 500 });
  }
}
