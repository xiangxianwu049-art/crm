import { planAutomaticAssignments, recordAutomaticAssignments } from "@/lib/automatic-assignment-server";
import { getCrmSessionUser } from "@/lib/crm-session";
import { assertImportPermission, buildImportPreview } from "@/lib/customer-import-server";
import type { ImportMapping } from "@/lib/customer-import-types";
import { getMissingOptionalCustomerColumn, omitCustomerColumn } from "@/lib/supabase/customer-schema-compat";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { Database } from "@/lib/supabase/database.types";

type ConfirmBody = {
  filename?: string;
  headers?: string[];
  mapping?: ImportMapping;
  rows?: { rawData?: Record<string, string> }[];
  targetPool?: "publicPool" | "openSea";
};

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    assertImportPermission(user);
    const body = await request.json() as ConfirmBody;
    const rawRows = (body.rows || []).map((row) => row.rawData || {}).slice(0, 2000);
    if (!body.filename || !body.headers?.length || !body.mapping || !rawRows.length) {
      return Response.json({ message: "缺少导入预览数据，请重新上传文件" }, { status: 400 });
    }
    const preview = await buildImportPreview(user, body.filename, body.headers, rawRows, body.mapping);
    const readyRows = preview.rows.filter((row) => row.status === "ready");
    const supabase = getSupabaseAdminClient();
    const now = new Date().toISOString();
    const { error: batchTableError } = await supabase.from("import_batches").select("id").limit(1);
    if (batchTableError) throw new Error(`导入批次表不可用：${batchTableError.message}。请先执行 customer-import-v1.sql`);
    const targetPool = body.targetPool === "openSea" ? "openSea" : "publicPool";
    const automaticAssignments = await planAutomaticAssignments(user, readyRows.map((row) => ({
      source: row.customer.source,
      teamName: row.customer.teamName || user.team_name,
    })));
    let inserts: Database["public"]["Tables"]["customers"]["Insert"][] = readyRows.map((row, index) => {
      const customer = row.customer;
      const automatic = customer.ownerMatched ? null : automaticAssignments[index];
      const unassignedPool = targetPool;
      const assignedOwner = customer.owner || automatic?.owner || null;
      return {
        id: crypto.randomUUID(),
        name: customer.name,
        company: "个人客户",
        phone: customer.normalizedPhone,
        product: customer.product,
        value: `¥ ${customer.requestedAmount.toLocaleString("zh-CN")}`,
        requested_amount: customer.requestedAmount,
        stage: "新线索",
        owner: assignedOwner,
        owner_id: customer.ownerId || automatic?.ownerId || null,
        team_name: customer.teamName || automatic?.teamName || user.team_name,
        days: 0,
        level: "B",
        pool: customer.ownerMatched || automatic ? "mine" : unassignedPool,
        reassign_reason: null,
        created_by: user.username,
        current_owner_assigned_at: assignedOwner ? now : null,
        current_owner_assigned_by: assignedOwner ? (automatic ? "system_auto_assign" : user.username) : null,
        current_owner_followed_at: null,
        next_follow_at: null,
        source: customer.source,
        created_date: customer.createdAt.slice(0, 10),
        lost_days: 0,
        wechat: null,
        occupation: null,
        provident_fund: null,
        monthly_income: null,
        total_debt: null,
        online_loan: null,
        credit_card_debt: null,
        inquiry_count: 0,
        tags: [],
        lead_created_at: customer.createdAt,
        lead_follow_status: "new",
        created_at: customer.createdAt,
      };
    });
    if (inserts.length) {
      while (true) {
        const { error } = await supabase.from("customers").insert(inserts);
        if (!error) break;
        const missingColumn = getMissingOptionalCustomerColumn(error);
        if (!missingColumn) throw error;
        inserts = inserts.map((item) => omitCustomerColumn(item, missingColumn));
      }
      await recordAutomaticAssignments(readyRows.flatMap((row, index) => {
        const assignment = automaticAssignments[index];
        return assignment && !row.customer.ownerMatched ? [{
          assignment,
          customerId: inserts[index].id,
          customerName: row.customer.name,
        }] : [];
      }));
      const notes = readyRows.flatMap((row, index) => row.customer.note ? [{
        customer_id: inserts[index].id,
        content: row.customer.note,
        updated_by: user.display_name || user.username,
      }] : []);
      if (notes.length) {
        const { error: notesError } = await supabase.from("customer_notes").upsert(notes, { onConflict: "customer_id" });
        if (notesError) throw notesError;
      }
      const { error: logError } = await supabase.from("operation_logs").insert(readyRows.map((row, index) => ({
        id: crypto.randomUUID(),
        customer_id: inserts[index].id,
        customer_name: row.customer.name,
        operator: automaticAssignments[index] && !row.customer.ownerMatched ? "系统自动分配" : user.display_name || user.username,
        action: automaticAssignments[index] && !row.customer.ownerMatched ? "表格导入并自动分配客户" : "表格导入客户",
        reason: automaticAssignments[index] && !row.customer.ownerMatched
          ? `来源文件：${body.filename}；${automaticAssignments[index]!.reason}；负责人：${automaticAssignments[index]!.owner}`
          : `来源文件：${body.filename}；导入去向：${targetPool === "openSea" ? "公海客户" : "公共池客户"}`,
      })));
      if (logError) throw logError;
    }
    const batchId = crypto.randomUUID();
    const { error: batchError } = await supabase.from("import_batches").insert({
      id: batchId,
      filename: body.filename,
      total_count: preview.summary.totalCount,
      success_count: readyRows.length,
      duplicate_count: preview.summary.duplicateCount,
      error_count: preview.summary.errorCount,
      skipped_count: preview.summary.skippedCount,
      operator: user.username,
    });
    if (batchError) {
      throw new Error(`客户已导入，但导入批次记录失败：${batchError.message}。请执行 customer-import-v1.sql`);
    }
    return Response.json({
      batchId,
      totalCount: preview.summary.totalCount,
      successCount: readyRows.length,
      duplicateCount: preview.summary.duplicateCount,
      errorCount: preview.summary.errorCount,
      skippedCount: preview.summary.skippedCount,
      rows: preview.rows,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "确认导入失败";
    return Response.json({ message }, { status: message === "无权导入客户" ? 403 : 400 });
  }
}
