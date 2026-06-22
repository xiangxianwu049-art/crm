import { getCrmSessionUser } from "@/lib/crm-session";
import { visibleCustomers } from "@/lib/customer-list-server";

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return /^86\d{11}$/.test(digits) ? digits.slice(-11) : digits;
}

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.view")) return Response.json({ message: "无权查重" }, { status: 403 });
    const phone = new URL(request.url).searchParams.get("phone") || "";
    const normalized = normalizePhone(phone);
    if (!normalized) return Response.json({ duplicates: [] });
    const rows = await visibleCustomers(user);
    const duplicates = rows.filter((customer) => customer.phone_normalized === normalized || normalizePhone(customer.phone) === normalized);
    return Response.json({
      duplicates: duplicates.map((customer) => ({
        id: customer.id,
        name: customer.name,
        owner: customer.owner || "未分配",
        stage: customer.stage,
        pool: customer.pool,
      })),
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "客户查重失败" }, { status: 500 });
  }
}
