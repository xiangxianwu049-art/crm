import { planAutomaticAssignments, recordAutomaticAssignments } from "@/lib/automatic-assignment-server";
import { getCrmSessionUser } from "@/lib/crm-session";
import { runCustomerFlow } from "@/lib/customer-flow-server";
import { canAssignToUsername, getDirectReportUsernames, isCustomerVisibleToUser } from "@/lib/organization-server";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { Database } from "@/lib/supabase/database.types";

type CustomerInsert = Database["public"]["Tables"]["customers"]["Insert"];

export async function GET() {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.view")) return Response.json({ message: "无权查看客户" }, { status: 403 });
    try {
      await runCustomerFlow(user);
    } catch (flowError) {
      console.warn("[Customer flow] 自动流转检查失败，继续读取客户列表：", flowError);
    }
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.from("customers").select("*").order("created_at", { ascending: false });
    if (error) return Response.json({ message: error.message }, { status: 400 });

    let customers = data;
    if (user.role_id !== "admin" && user.role_id !== "boss") {
      const reportUsernames = user.role_id === "manager"
        ? await getDirectReportUsernames(supabase, user.username, user.team_name)
        : new Set<string>();
      customers = data.filter((customer) => isCustomerVisibleToUser(customer, user, reportUsernames, {
        includeOpenSea: true,
        includeTeamReassign: true,
      }));
    }
    return Response.json({ customers });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取客户失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("customer.edit")) return Response.json({ message: "无权录入客户" }, { status: 403 });
    const body = await request.json() as CustomerInsert;
    const supabase = getSupabaseAdminClient();
    const now = new Date().toISOString();
    const requestedOwner = body.owner && !["未分配", "null"].includes(body.owner) ? body.owner.trim() : null;
    let ownerProfile: { id: string; username: string; team_name: string | null } | null = null;
    let automaticAssignment = null;

    if (user.role_id === "sales") {
      ownerProfile = { id: user.id, username: user.username, team_name: user.team_name };
    } else if (requestedOwner) {
      const { profile: data, allowed } = await canAssignToUsername(supabase, user, requestedOwner);
      if (!data) return Response.json({ message: "所选负责人不存在或已停用" }, { status: 400 });
      if (!allowed) {
        return Response.json({ message: "主管只能分配给本人或直属下属" }, { status: 403 });
      }
      ownerProfile = data;
    } else if (["manager", "admin", "boss"].includes(user.role_id)) {
      [automaticAssignment] = await planAutomaticAssignments(user, [{
        source: body.source || "销售录入",
        teamName: body.team_name || user.team_name,
      }]);
      if (automaticAssignment) {
        ownerProfile = {
          id: automaticAssignment.ownerId,
          username: automaticAssignment.owner,
          team_name: automaticAssignment.teamName,
        };
      }
    }

    const noOwnerPool = user.role_id === "manager"
      ? "reassign"
      : body.pool === "reassign" ? "reassign" : "publicPool";
    const customer: CustomerInsert = {
      ...body,
      stage: body.stage || "新线索",
      owner: ownerProfile?.username || null,
      owner_id: ownerProfile?.id || null,
      team_name: ownerProfile?.team_name || user.team_name || null,
      pool: ownerProfile ? (body.pool === "important" ? "important" : "mine") : noOwnerPool,
      reassign_reason: noOwnerPool === "reassign" ? body.reassign_reason || "待主管分配" : null,
      created_by: user.username,
      current_owner_assigned_at: ownerProfile ? now : null,
      current_owner_assigned_by: ownerProfile ? (automaticAssignment ? "system_auto_assign" : user.username) : null,
      current_owner_followed_at: null,
    };
    let insertPayload = customer;
    while (true) {
      const { data, error } = await supabase.from("customers").insert(insertPayload).select("*").single();
      if (!error) {
        if (automaticAssignment) {
          await recordAutomaticAssignments([{
            assignment: automaticAssignment,
            customerId: data.id,
            customerName: data.name,
          }]);
          await supabase.from("operation_logs").insert({
            id: crypto.randomUUID(),
            customer_id: data.id,
            customer_name: data.name,
            operator: "系统自动分配",
            action: "自动分配客户",
            reason: `${automaticAssignment.reason}，负责人：${automaticAssignment.owner}`,
          });
        }
        return Response.json({ customer: data, automaticAssignment });
      }
      const missingColumn = getMissingOptionalCustomerColumn(error);
      if (!missingColumn || !(missingColumn in insertPayload)) {
        return Response.json({ message: error.message }, { status: 400 });
      }
      insertPayload = omitCustomerColumn(insertPayload, missingColumn);
    }
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "录入客户失败" }, { status: 500 });
  }
}
