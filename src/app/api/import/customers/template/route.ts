import { getCrmSessionUser } from "@/lib/crm-session";
import { assertImportPermission } from "@/lib/customer-import-server";

export async function GET() {
  try {
    assertImportPermission(await getCrmSessionUser());
    const csv = "\uFEFF客户姓名,手机号,负责人,客户来源,申请金额,产品,备注,创建时间\n张三,13800138000,,表格导入,100000,个人信用贷,测试客户,2026-06-15";
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="customer-import-template.csv"',
      },
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "下载模板失败" }, { status: 403 });
  }
}
