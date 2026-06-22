import { filteredCustomers, parseCustomerListFilters } from "@/lib/customer-list-server";
import { getCrmSessionUser } from "@/lib/crm-session";

function csvCell(value: unknown) {
  let content = String(value ?? "");
  if (/^[=+\-@]/.test(content)) content = `'${content}`;
  return `"${content.replaceAll('"', '""')}"`;
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.export") && !user?.permissions.includes("customer.view")) return Response.json({ message: "无权导出客户" }, { status: 403 });
    const body = await request.json() as { ids?: string[]; query?: string };
    const filters = parseCustomerListFilters(`http://local/?${body.query || ""}`);
    const rows = await filteredCustomers(user, filters, body.ids?.length ? body.ids.slice(0, 200) : undefined);
    const headers = ["客户姓名", "手机号", "负责人", "客户阶段", "客户来源", "客户池", "申请金额", "未跟进天数", "最近跟进时间", "最近跟进摘要", "创建时间"];
    const lines = [
      headers.map(csvCell).join(","),
      ...rows.map((row) => [
        row.name, row.phone, row.owner || "未分配", row.stage, row.source || "", row.pool,
        row.requested_amount ?? row.value, row.days, row.last_follow_at || "", row.last_follow_summary || "", row.created_at,
      ].map(csvCell).join(",")),
    ];
    return new Response(`\uFEFF${lines.join("\r\n")}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="customers-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "导出客户失败" }, { status: 500 });
  }
}
