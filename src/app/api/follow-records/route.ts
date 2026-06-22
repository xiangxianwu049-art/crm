import { getCrmSessionUser } from "@/lib/crm-session";
import { sendFeishuBotMessage } from "@/lib/integrations/feishu";
import { classifyFollowResult } from "@/lib/lead-follow-rules";
import { canManageCustomer, getDirectReportUsernames } from "@/lib/organization-server";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import { after } from "next/server";

type FollowInsert = Database["public"]["Tables"]["follow_records"]["Insert"];
type CustomerUpdate = Database["public"]["Tables"]["customers"]["Update"];

const optionalFollowColumns = new Set(["customer_name", "operator", "method", "result", "content", "tags", "is_effective_contact", "is_invalid_contact", "no_need_full_follow", "no_need_reason", "next_follow_at"]);
const optionalCustomerFollowColumns = new Set(["lead_created_at", "first_contacted_at", "effective_contact_at", "lead_follow_status", "no_need_full_follow", "no_need_reason", "last_follow_at", "last_follow_summary", "next_follow_at", "current_owner_followed_at"]);

function missingColumn(error: { message?: string } | null, table: "follow_records" | "customers") {
  const match = error?.message?.match(new RegExp(`Could not find the '([^']+)' column of '${table}'`));
  return match?.[1] || null;
}

function inferMethod(action: string, note: string) {
  const text = `${action} ${note}`;
  if (/微信|企微/.test(text)) return "微信";
  if (/面谈|到店|面签|视频/.test(text)) return /视频/.test(text) ? "视频沟通" : "面谈";
  return "电话";
}

function inferResult(action: string, note: string) {
  const results = ["电话未接通", "暂时不需要", "在忙晚点联系", "无人接", "黑名单", "空号", "外地", "停机", "关机", "风险客户", "已签约"];
  return results.find((item) => note.includes(item)) || action || "跟进记录";
}

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("followup.view")) return Response.json({ message: "无权查看跟进记录" }, { status: 403 });
    const customerId = new URL(request.url).searchParams.get("customerId");
    const supabase = getSupabaseAdminClient();
    let query = supabase.from("follow_records").select("*").order("created_at", { ascending: false });
    if (customerId) query = query.eq("customer_id", customerId);
    const { data, error } = await query;
    if (error) return Response.json({ message: error.message }, { status: 400 });
    if (user.role_id === "admin" || user.role_id === "boss") return Response.json({ records: data });
    const { data: scopedCustomers } = await supabase.from("customers").select("id,owner,pool,team_name");
    let reportUsernames = new Set<string>();
    if (user.role_id === "manager") {
      reportUsernames = await getDirectReportUsernames(supabase, user.username, user.team_name);
    }
    const ids = new Set((scopedCustomers || []).filter((customer) =>
      [user.display_name, user.username].includes(customer.owner || "")
      || (user.role_id === "manager" && Boolean(customer.owner && reportUsernames.has(customer.owner)))
      || (user.role_id === "manager" && customer.pool === "reassign" && (customer.team_name || "未分组") === (user.team_name || "未分组")),
    ).map((customer) => customer.id));
    return Response.json({ records: data.filter((record) => ids.has(record.customer_id)) });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取跟进记录失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user?.permissions.includes("followup.create")) return Response.json({ message: "无权新增跟进记录" }, { status: 403 });
    const body = await request.json() as { id?: string; customerId?: string; action?: string; note?: string; method?: string; result?: string; content?: string; tags?: string[]; nextFollowAt?: string | null };
    if (!body.id || !body.customerId || !body.note?.trim()) return Response.json({ message: "跟进资料不完整" }, { status: 400 });
    const customerId = body.customerId;
    const supabase = getSupabaseAdminClient();
    const { data: customer } = await supabase.from("customers").select("*").eq("id", customerId).maybeSingle();
    if (!customer) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canManageCustomer(supabase, user, customer)) {
      return Response.json({ message: "只能跟进本人、直属下属或本团队再分配客户" }, { status: 403 });
    }
    const action = body.action || "跟进备注";
    const note = body.note.trim();
    const method = body.method?.trim() || inferMethod(action, note);
    const result = body.result?.trim() || inferResult(action, note);
    const operatorName = user.display_name || user.username;
    const operatorUsername = user.username;
    const classification = classifyFollowResult(result, note);
    const followPayload: FollowInsert = {
      id: body.id, customer_id: customerId, action: body.action || "跟进备注",
      note, user_name: operatorName, customer_name: customer.name, operator: operatorUsername, method, result,
      content: body.content?.trim() || note, tags: body.tags || [],
      is_effective_contact: classification.isEffectiveContact,
      is_invalid_contact: classification.isInvalidContact,
      no_need_full_follow: classification.noNeedFullFollow,
      no_need_reason: classification.noNeedReason,
      next_follow_at: body.nextFollowAt || null,
    };
    while (true) {
      const { error } = await supabase.from("follow_records").insert(followPayload);
      if (!error) break;
      const column = missingColumn(error, "follow_records");
      if (!column || !optionalFollowColumns.has(column) || !(column in followPayload)) {
        return Response.json({ message: error.message }, { status: 400 });
      }
      delete (followPayload as Record<string, unknown>)[column];
    }

    const customerUrl = `${new URL(request.url).origin}/customers/${customerId}`;
    const sessionCookie = request.headers.get("cookie");
    after(async () => {
      const now = new Date().toISOString();
      const customerChanges: CustomerUpdate = {
        first_contacted_at: customer.first_contacted_at || now,
        effective_contact_at: classification.isEffectiveContact ? customer.effective_contact_at || now : customer.effective_contact_at,
        lead_follow_status: classification.leadFollowStatus,
        no_need_full_follow: classification.noNeedFullFollow || Boolean(customer.no_need_full_follow),
        no_need_reason: classification.noNeedReason || customer.no_need_reason,
        last_follow_at: now,
        last_follow_summary: note,
        next_follow_at: body.nextFollowAt || null,
        days: 0,
        lost_days: 0,
      };
      const assignedAt = customer.current_owner_assigned_at || customer.created_at;
      const ownerMatched = Boolean(customer.owner && [user.username, user.display_name].includes(customer.owner));
      const shouldMarkCurrentOwnerFollowed = ownerMatched
        && !customer.current_owner_followed_at
        && (!assignedAt || new Date(now).getTime() >= new Date(assignedAt).getTime());
      if (shouldMarkCurrentOwnerFollowed) {
        customerChanges.current_owner_followed_at = now;
      }
      while (true) {
        const { error } = await supabase.from("customers").update(customerChanges).eq("id", customerId);
        if (!error) break;
        const column = missingColumn(error, "customers");
        if (!column || !optionalCustomerFollowColumns.has(column) || !(column in customerChanges)) {
          console.warn("[Follow records] 更新客户最近跟进信息失败：", error.message);
          break;
        }
        delete (customerChanges as Record<string, unknown>)[column];
      }
      await sendFeishuBotMessage([
        "【客户跟进提醒】",
        `客户：${customer.name}`,
        `负责人：${customer.owner || "未分配"}`,
        `跟进人：${operatorName}`,
        `跟进方式：${method}`,
        `跟进结果：${result}`,
        `跟进内容：${note}`,
        `下次跟进：${body.nextFollowAt ? new Date(body.nextFollowAt).toLocaleString("zh-CN", { hour12: false }) : "待设置"}`,
        `查看客户：${customerUrl}`,
      ].join("\n"));
      if (classification.shouldTriggerAi && process.env.DEEPSEEK_API_KEY) {
        try {
          const response = await fetch(`${new URL(request.url).origin}/api/ai/analyze-customer`, {
            method: "POST",
            headers: { "content-type": "application/json", ...(sessionCookie ? { cookie: sessionCookie } : {}) },
            body: JSON.stringify({ customerId }),
            signal: AbortSignal.timeout(20_000),
          });
          if (!response.ok) console.warn("[Follow records] 自动 AI 分析失败：", await response.text());
        } catch (error) {
          console.warn("[Follow records] 自动 AI 分析失败：", error);
        }
      }
    });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "提交跟进记录失败" }, { status: 500 });
  }
}
