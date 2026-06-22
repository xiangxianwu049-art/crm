import { requirePermission } from "@/lib/supabase/server-admin";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import type { Database } from "@/lib/supabase/database.types";

type CustomerUpdate = Database["public"]["Tables"]["customers"]["Update"];

async function canManageEmployee(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  user: NonNullable<Awaited<ReturnType<typeof import("@/lib/crm-session").getCrmSessionUser>>>,
  id: string,
) {
  const { data, error } = await supabase.from("users").select("id,username,display_name,team_name,manager_username").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return { allowed: false, employee: null };
  if (user.role_id === "admin" || user.role_id === "boss") return { allowed: true, employee: data };
  return { allowed: user.role_id === "manager" && data.manager_username === user.username, employee: data };
}

export async function PATCH(request: Request, context: RouteContext<"/api/employees/[id]">) {
  try {
    const { supabase, profile: user } = await requirePermission(request, "employee.manage");
    const { id } = await context.params;
    const scope = await canManageEmployee(supabase, user, id);
    if (!scope.employee) return Response.json({ message: "员工不存在" }, { status: 404 });
    if (!scope.allowed) return Response.json({ message: "只能管理员工或自己的直属下属" }, { status: 403 });
    const body = await request.json() as { action?: "reset-password" | "set-active"; password?: string; active?: boolean };
    if (body.action === "reset-password") {
      if (!body.password || body.password.length < 6) return Response.json({ message: "密码至少需要6位" }, { status: 400 });
      const { data: passwordHash, error: hashError } = await supabase.rpc("hash_crm_password", { raw_password: body.password });
      if (hashError || !passwordHash) return Response.json({ message: hashError?.message || "密码加密失败" }, { status: 400 });
      const { error } = await supabase.from("users").update({ password_hash: passwordHash }).eq("id", id);
      if (error) return Response.json({ message: error.message }, { status: 400 });
      return Response.json({ ok: true });
    }
    if (body.action === "set-active") {
      const employee = scope.employee;
      const { error } = await supabase.from("users").update({ is_active: Boolean(body.active) }).eq("id", id);
      if (error) return Response.json({ message: error.message }, { status: 400 });
      if (!body.active && employee) {
        let changes: CustomerUpdate = {
          owner: null,
          owner_id: null,
          team_name: employee.team_name,
          pool: "reassign",
          reassign_reason: "负责人账号已停用",
          current_owner_assigned_at: null,
          current_owner_assigned_by: null,
          current_owner_followed_at: null,
        };
        while (true) {
          const { error: customerError } = await supabase.from("customers").update(changes).in("owner", [employee.username, employee.display_name]);
          if (!customerError) break;
          const missingColumn = getMissingOptionalCustomerColumn(customerError);
          if (!missingColumn || !(missingColumn in changes)) {
            return Response.json({ message: `员工已停用，但客户转入再分配池失败：${customerError.message}` }, { status: 400 });
          }
          changes = omitCustomerColumn(changes, missingColumn);
        }
      }
      return Response.json({ ok: true });
    }
    return Response.json({ message: "不支持的员工操作" }, { status: 400 });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "员工操作失败" }, { status: 403 });
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/employees/[id]">) {
  try {
    const { supabase, profile: user } = await requirePermission(request, "employee.manage");
    const { id } = await context.params;
    if (id === user.id) return Response.json({ message: "不能删除当前登录账号" }, { status: 400 });
    const scope = await canManageEmployee(supabase, user, id);
    if (!scope.employee) return Response.json({ message: "员工不存在" }, { status: 404 });
    if (!scope.allowed) return Response.json({ message: "只能删除自己的直属下属" }, { status: 403 });
    const employee = scope.employee;
    if (employee) {
      let changes: CustomerUpdate = {
        owner: null,
        owner_id: null,
        team_name: employee.team_name,
        pool: "reassign",
        reassign_reason: "负责人已离职或账号已删除",
        current_owner_assigned_at: null,
        current_owner_assigned_by: null,
        current_owner_followed_at: null,
      };
      while (true) {
        const { error: customerError } = await supabase.from("customers").update(changes).in("owner", [employee.username, employee.display_name]);
        if (!customerError) break;
        const missingColumn = getMissingOptionalCustomerColumn(customerError);
        if (!missingColumn || !(missingColumn in changes)) {
          return Response.json({ message: `客户转入再分配池失败：${customerError.message}` }, { status: 400 });
        }
        changes = omitCustomerColumn(changes, missingColumn);
      }
    }
    const { error: profileError } = await supabase.from("users").delete().eq("id", id);
    if (profileError) return Response.json({ message: profileError.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "删除员工失败" }, { status: 403 });
  }
}
