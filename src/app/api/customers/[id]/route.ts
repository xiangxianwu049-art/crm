import { getCrmSessionUser } from "@/lib/crm-session";
import { canAssignToUsername, canManageCustomer } from "@/lib/organization-server";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { Database } from "@/lib/supabase/database.types";

type CustomerUpdate = Database["public"]["Tables"]["customers"]["Update"];

export async function PATCH(request: Request, context: RouteContext<"/api/customers/[id]">) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.edit")) return Response.json({ message: "无权编辑客户" }, { status: 403 });
    const { id } = await context.params;
    const body = await request.json() as CustomerUpdate;
    const supabase = getSupabaseAdminClient();
    const now = new Date().toISOString();
    const { data: existing } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
    if (!existing) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canManageCustomer(supabase, user, existing)) {
      return Response.json({ message: "只能编辑本人、直属下属或本团队再分配客户" }, { status: 403 });
    }

    let safeChanges: CustomerUpdate = omitCustomerColumn(body, "created_by");
    if (!user.permissions.includes("customer.assign")) {
      safeChanges = {
        ...body,
        owner: existing.owner,
        owner_id: existing.owner_id,
        team_name: existing.team_name,
        pool: existing.pool,
        reassign_reason: existing.reassign_reason,
        current_owner_assigned_at: existing.current_owner_assigned_at,
        current_owner_assigned_by: existing.current_owner_assigned_by,
        current_owner_followed_at: existing.current_owner_followed_at,
      };
    } else if (body.pool === "reassign" || !body.owner || ["未分配", "null"].includes(body.owner)) {
      const unassignedPool = body.pool === "openSea"
        ? "openSea"
        : body.pool === "publicPool" && user.role_id === "admin"
          ? "publicPool"
          : "reassign";
      safeChanges = {
        ...body,
        owner: null,
        owner_id: null,
        team_name: existing.team_name || user.team_name,
        pool: unassignedPool,
        reassign_reason: unassignedPool === "reassign" ? body.reassign_reason || "主管回收" : null,
        current_owner_assigned_at: null,
        current_owner_assigned_by: null,
        current_owner_followed_at: null,
      };
    } else if (body.owner !== existing.owner) {
      const assigneeResult = await canAssignToUsername(supabase, user, body.owner);
      const assignee = assigneeResult.profile;
      if (!assignee) return Response.json({ message: "所选负责人不存在或已停用" }, { status: 400 });
      if (!assigneeResult.allowed) {
        return Response.json({ message: "主管只能分配给本人或直属下属" }, { status: 403 });
      }
      safeChanges = {
        ...body,
        owner: assignee.username,
        owner_id: assignee.id,
        team_name: assignee.team_name,
        reassign_reason: null,
        current_owner_assigned_at: now,
        current_owner_assigned_by: user.username,
        current_owner_followed_at: null,
      };
    }

    safeChanges = omitCustomerColumn(safeChanges, "created_by");
    while (true) {
      const { data, error } = await supabase.from("customers").update(safeChanges).eq("id", id).select("*").single();
      if (!error) return Response.json({ customer: data });
      const missingColumn = getMissingOptionalCustomerColumn(error);
      if (!missingColumn || !(missingColumn in safeChanges)) {
        return Response.json({ message: error.message }, { status: 400 });
      }
      safeChanges = omitCustomerColumn(safeChanges, missingColumn);
    }
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "更新客户失败" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext<"/api/customers/[id]">) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.delete")) return Response.json({ message: "无权删除客户" }, { status: 403 });
    const { id } = await context.params;
    const supabase = getSupabaseAdminClient();
    const { data: existing, error: readError } = await supabase.from("customers").select("owner,pool,team_name").eq("id", id).maybeSingle();
    if (readError) return Response.json({ message: readError.message }, { status: 400 });
    if (!existing) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canManageCustomer(supabase, user, existing)) return Response.json({ message: "无权删除该客户" }, { status: 403 });
    const { error } = await supabase.from("customers").delete().eq("id", id);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "删除客户失败" }, { status: 500 });
  }
}
