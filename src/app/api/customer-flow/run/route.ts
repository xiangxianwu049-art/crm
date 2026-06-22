import { getCrmSessionUser } from "@/lib/crm-session";
import { runCustomerFlow } from "@/lib/customer-flow-server";

export async function POST() {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.assign") || !["manager", "admin", "boss"].includes(user.role_id)) {
      return Response.json({ message: "无权执行客户流转检查" }, { status: 403 });
    }
    const result = await runCustomerFlow(user);
    if (!result.tableReady) return Response.json({ message: "客户流转设置表尚未创建，请先执行 customer-flow-settings.sql" }, { status: 503 });
    return Response.json(result);
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "执行客户流转检查失败" }, { status: 500 });
  }
}
