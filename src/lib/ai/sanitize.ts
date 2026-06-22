import type { Json } from "@/lib/supabase/database.types";
import type { CustomerAIInput, CustomerForAI } from "./types";

type FollowRecord = {
  method?: string | null;
  action?: string | null;
  result?: string | null;
  content?: string | null;
  note?: string | null;
  created_at: string;
};

function sanitizeFreeText(value: unknown) {
  return String(value || "")
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, (phone) => `${phone.slice(0, 3)}****${phone.slice(-4)}`)
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, "[身份证已脱敏]")
    .replace(/(?<!\d)\d{16,19}(?!\d)/g, "[银行卡已脱敏]")
    .replace(/(家庭住址|详细地址|现住址|住址|地址)\s*[:：]\s*[^，。；;\n]+/g, "$1：[已脱敏]")
    .trim();
}

function meaningful(value: unknown, fallback = "未提供") {
  const sanitized = sanitizeFreeText(value);
  return sanitized || fallback;
}

export function sanitizeCustomerForAI(customer: CustomerForAI, followRecords: FollowRecord[], customerNote = ""): CustomerAIInput {
  const customerTitle = `${customer.name?.trim().slice(0, 1) || "该"}客户`;
  const profile: CustomerAIInput["profile"] = {
    客户称呼: customerTitle,
    客户类型或单位: meaningful(customer.company),
    职业: meaningful(customer.occupation),
    意向产品: meaningful(customer.product),
    申请金额: meaningful(customer.value),
    月收入: meaningful(customer.monthly_income),
    公积金: meaningful(customer.provident_fund),
    总负债: meaningful(customer.total_debt),
    网贷金额: meaningful(customer.online_loan),
    信用卡金额: meaningful(customer.credit_card_debt),
    征信查询次数: customer.inquiry_count || 0,
    当前阶段: meaningful(customer.stage),
    客户来源: meaningful(customer.source),
    客户标签: customer.tags || [],
    最近跟进摘要: meaningful(customer.last_follow_summary),
    下次跟进计划: meaningful(customer.next_follow_at),
  };
  const sanitizedFollows = followRecords.slice(0, 20).map((record) => ({
    method: meaningful(record.method || record.action),
    result: meaningful(record.result),
    content: meaningful(record.content || record.note),
    createdAt: record.created_at,
  }));
  const note = sanitizeFreeText(customerNote);
  const lines = Object.entries(profile).map(([label, value]) => `${label}：${Array.isArray(value) ? value.join("、") || "未提供" : value}`);
  if (note) lines.push(`客户备注：${note}`);
  lines.push("最近跟进记录：", ...sanitizedFollows.map((record) => `${record.createdAt}｜${record.method}｜${record.result}｜${record.content}`));
  return {
    customerId: customer.id,
    customerName: customer.name,
    customerTitle,
    profile,
    customerNote: note,
    followRecords: sanitizedFollows,
    inputSummary: lines.join("\n"),
    inputSnapshot: { profile, customer_note: note, follow_records: sanitizedFollows } as unknown as Json,
  };
}

