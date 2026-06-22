import { editableCustomers, visibleCustomers } from "@/lib/customer-list-server";
import { getCrmSessionUser } from "@/lib/crm-session";
import { canAssignToUsername } from "@/lib/organization-server";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { Database } from "@/lib/supabase/database.types";

type BatchAction = "assign" | "openSea" | "reassign" | "important" | "cancelImportant" | "delete";

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    const body = await request.json() as { ids?: string[]; action?: BatchAction; owner?: string; nextFollowAt?: string; reason?: string };
    const ids = [...new Set(body.ids || [])].slice(0, 200);
    if (!ids.length || !body.action) return Response.json({ message: "请选择客户和批量操作" }, { status: 400 });
    if (body.action === "delete" && !user.permissions.includes("customer.delete")) return Response.json({ message: "无权批量删除客户" }, { status: 403 });
    if (body.action === "assign" && !user.permissions.includes("customer.assign")) return Response.json({ message: "无权批量分配客户" }, { status: 403 });
    if (!["delete", "assign"].includes(body.action) && !user.permissions.includes("customer.edit")) return Response.json({ message: "无权批量修改客户" }, { status: 403 });

    const supabase = getSupabaseAdminClient();
    const now = new Date().toISOString();
    const visible = await visibleCustomers(user);
    const rows = await editableCustomers(user, visible.filter((customer) => ids.includes(customer.id)));
    if (rows.length !== ids.length) return Response.json({ message: "部分客户不存在或超出你的操作范围" }, { status: 403 });

    let changes: Database["public"]["Tables"]["customers"]["Update"] = {};
    let actionName = "";
    let reason = "";
    if (body.action === "assign") {
      if (!body.owner) return Response.json({ message: "请选择负责人" }, { status: 400 });
      const result = await canAssignToUsername(supabase, user, body.owner);
      const assignee = result.profile;
      if (!assignee) return Response.json({ message: "负责人不存在或已停用" }, { status: 400 });
      if (!result.allowed) {
        return Response.json({ message: "主管只能分配给本人或直属下属" }, { status: 403 });
      }
      changes = {
        owner: assignee.username,
        owner_id: assignee.id,
        team_name: assignee.team_name,
        pool: "mine",
        reassign_reason: null,
        current_owner_assigned_at: now,
        current_owner_assigned_by: user.username,
        current_owner_followed_at: null,
      };
      actionName = "批量分配负责人";
      reason = body.reason ? `${body.reason}；批量分配给 ${assignee.username}` : `批量分配给 ${assignee.username}`;
    } else if (body.action === "openSea") {
      changes = {
        owner: null,
        owner_id: null,
        pool: "openSea",
        reassign_reason: null,
        next_follow_at: null,
        current_owner_assigned_at: null,
        current_owner_assigned_by: null,
        current_owner_followed_at: null,
      };
      actionName = "批量转入公海";
      reason = "管理人员批量转入公海";
    } else if (body.action === "reassign") {
      if (!user.permissions.includes("customer.assign")) return Response.json({ message: "无权转入再分配池" }, { status: 403 });
      changes = {
        owner: null,
        owner_id: null,
        pool: "reassign",
        reassign_reason: body.reason || "主管回收",
        next_follow_at: null,
        current_owner_assigned_at: null,
        current_owner_assigned_by: null,
        current_owner_followed_at: null,
      };
      actionName = "批量转入再分配池";
      reason = body.reason || "主管回收";
    } else if (body.action === "important") {
      if (!body.nextFollowAt) return Response.json({ message: "标记重要客户必须设置下次跟进时间" }, { status: 400 });
      changes = { pool: "important", next_follow_at: body.nextFollowAt };
      actionName = "批量标记重要客户";
      reason = `下次跟进 ${body.nextFollowAt}`;
    } else if (body.action === "cancelImportant") {
      changes = { pool: "mine", next_follow_at: null };
      actionName = "批量取消重要客户";
      reason = "批量取消重要标记";
    }

    if (body.action === "delete") {
      const { error } = await supabase.from("customers").delete().in("id", ids);
      if (error) throw error;
      actionName = "批量删除客户";
      reason = "管理员批量删除";
    } else {
      while (true) {
        const { error } = await supabase.from("customers").update(changes).in("id", ids);
        if (!error) break;
        const missingColumn = getMissingOptionalCustomerColumn(error);
        if (!missingColumn || !(missingColumn in changes)) throw error;
        changes = omitCustomerColumn(changes, missingColumn);
      }
    }
    const { error: logError } = await supabase.from("operation_logs").insert(rows.map((customer) => ({
      id: crypto.randomUUID(),
      customer_id: customer.id,
      customer_name: customer.name,
      operator: user.display_name || user.username,
      action: actionName,
      reason,
    })));
    if (logError) throw logError;
    return Response.json({ ok: true, count: rows.length });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "批量操作失败" }, { status: 500 });
  }
}
