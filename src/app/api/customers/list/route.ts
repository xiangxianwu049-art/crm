import { filteredCustomers, parseCustomerListFilters } from "@/lib/customer-list-server";
import { getCrmSessionUser } from "@/lib/crm-session";

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.view")) return Response.json({ message: "无权查看客户" }, { status: 403 });
    const filters = parseCustomerListFilters(request.url);
    const rows = await filteredCustomers(user, filters);
    const start = (filters.page - 1) * filters.pageSize;
    return Response.json({
      customers: rows.slice(start, start + filters.pageSize),
      total: rows.length,
      page: filters.page,
      pageSize: filters.pageSize,
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取客户列表失败" }, { status: 500 });
  }
}
