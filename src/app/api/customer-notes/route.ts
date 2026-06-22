import { getCrmSessionUser } from "@/lib/crm-session";
import { canManageCustomer } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

function isMissingCustomerNotes(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("customer_notes"));
}

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.view")) return Response.json({ message: "无权查看客户备注" }, { status: 403 });
    const customerId = new URL(request.url).searchParams.get("customerId");
    if (!customerId) return Response.json({ message: "缺少 customerId" }, { status: 400 });
    const supabase = getSupabaseAdminClient();
    const { data: customer, error: customerError } = await supabase.from("customers").select("owner,team_name,pool").eq("id", customerId).maybeSingle();
    if (customerError) return Response.json({ message: customerError.message }, { status: 400 });
    if (!customer) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canManageCustomer(supabase, user, customer)) return Response.json({ message: "无权查看该客户备注" }, { status: 403 });
    const { data, error } = await supabase.from("customer_notes").select("content").eq("customer_id", customerId).maybeSingle();
    if (isMissingCustomerNotes(error)) return Response.json({ note: "", tableReady: false });
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ note: data?.content || "", tableReady: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取客户备注失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.edit")) return Response.json({ message: "无权保存客户备注" }, { status: 403 });
    const body = await request.json() as { customerId?: string; content?: string };
    if (!body.customerId) return Response.json({ message: "缺少 customerId" }, { status: 400 });
    const supabase = getSupabaseAdminClient();
    const { data: customer, error: customerError } = await supabase.from("customers").select("owner,team_name,pool").eq("id", body.customerId).maybeSingle();
    if (customerError) return Response.json({ message: customerError.message }, { status: 400 });
    if (!customer) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canManageCustomer(supabase, user, customer)) return Response.json({ message: "无权保存该客户备注" }, { status: 403 });
    const { error } = await supabase.from("customer_notes").upsert({
      customer_id: body.customerId,
      content: body.content || "",
      updated_by: user.display_name || user.username,
    }, { onConflict: "customer_id" });
    if (isMissingCustomerNotes(error)) {
      return Response.json({ message: "客户备注表尚未创建，请先执行 customer-notes.sql。" }, { status: 503 });
    }
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "保存客户备注失败" }, { status: 500 });
  }
}
