import { clearCrmSession, getCrmSessionUser } from "@/lib/crm-session";

export async function GET() {
  const user = await getCrmSessionUser();
  if (!user) return Response.json({ message: "未登录" }, { status: 401 });
  return Response.json({ user });
}

export async function DELETE() {
  await clearCrmSession();
  return Response.json({ ok: true });
}
