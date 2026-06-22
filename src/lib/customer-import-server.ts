import "server-only";

import { createRequire } from "node:module";
import { getDirectReportUsernames } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { ImportField, ImportMapping, ImportPreviewResponse, ImportPreviewRow } from "@/lib/customer-import-types";

type SessionUser = {
  id: string;
  username: string;
  display_name: string;
  role_id: string;
  team_name: string | null;
  permissions: string[];
};

const aliases: Record<ImportField, string[]> = {
  name: ["姓名", "客户姓名", "客户", "name", "customer_name"],
  phone: ["手机", "手机号", "电话", "联系电话", "客户电话", "phone", "mobile"],
  owner: ["负责人", "业务员", "跟进人", "顾问", "owner", "salesman"],
  source: ["来源", "渠道", "渠道来源", "客户来源", "source"],
  amount: ["金额", "申请金额", "额度", "贷款额度", "amount", "requested_amount"],
  note: ["备注", "客户备注", "跟进备注", "note", "remark"],
  createdAt: ["创建时间", "申请时间", "导入时间", "created_at", "apply_time"],
  product: ["产品", "贷款产品", "product"],
};

function emptyMapping(): ImportMapping {
  return { name: "", phone: "", owner: "", source: "", amount: "", note: "", createdAt: "", product: "" };
}

export function suggestImportMapping(headers: string[]) {
  const result = emptyMapping();
  for (const field of Object.keys(aliases) as ImportField[]) {
    result[field] = headers.find((header) => aliases[field].some((alias) => alias.toLowerCase() === header.trim().toLowerCase())) || "";
  }
  return result;
}

export function normalizeImportPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("86")) digits = digits.slice(2);
  return digits;
}

function parseAmount(value: string) {
  if (!value.trim()) return { value: 0, error: "" };
  const normalized = value.replace(/[,\s¥￥元]/g, "");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? { value: amount, error: "" } : { value: 0, error: "金额格式错误" };
}

function parseDate(value: string) {
  if (!value.trim()) return { value: new Date().toISOString(), error: "" };
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 20000 && numeric < 100000) {
    const excelDate = new Date(Date.UTC(1899, 11, 30) + numeric * 24 * 60 * 60 * 1000);
    return { value: excelDate.toISOString(), error: "" };
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? { value: new Date().toISOString(), error: "日期格式错误" } : { value: date.toISOString(), error: "" };
}

export async function parseImportFile(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["xlsx", "xls", "csv"].includes(extension)) throw new Error("仅支持 .xlsx、.xls、.csv 文件");
  if (file.size > 10 * 1024 * 1024) throw new Error("文件不能超过 10MB");
  let sourceRows: Record<string, unknown>[];
  if (extension === "csv") {
    sourceRows = parseCsv(await file.text());
  } else {
    try {
      const packageName = "xlsx";
      const XLSX = createRequire(import.meta.url)(packageName) as {
        read: (data: ArrayBuffer, options: { type: string; cellDates: boolean }) => { Sheets: Record<string, unknown>; SheetNames: string[] };
        utils: { sheet_to_json: <T>(sheet: unknown, options: { defval: string; raw: boolean }) => T[] };
      };
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error("文件中没有可读取的工作表");
      sourceRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "", raw: false });
    } catch (error) {
      if (error instanceof Error && error.message === "文件中没有可读取的工作表") throw error;
      throw new Error("Excel 解析依赖 xlsx 尚未安装，请先执行 npm install xlsx，或暂时使用 CSV 文件");
    }
  }
  if (!sourceRows.length) throw new Error("文件中没有客户数据");
  if (sourceRows.length > 2000) throw new Error("第一版单次最多导入 2000 条客户");
  const headers = [...new Set(sourceRows.flatMap((row) => Object.keys(row)))];
  const rows = sourceRows.map((row) => Object.fromEntries(headers.map((header) => [header, String(row[header] ?? "").trim()])));
  return { headers, rows };
}

function parseCsv(text: string) {
  const lines: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === "\"") {
      if (quoted && input[index + 1] === "\"") {
        value += "\"";
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell.trim())) lines.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }
  row.push(value);
  if (row.some((cell) => cell.trim())) lines.push(row);
  const headers = (lines.shift() || []).map((header) => header.trim());
  return lines.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] || ""])));
}

export function assertImportPermission(user: SessionUser | null): asserts user is SessionUser {
  if (!user || !["admin", "manager", "boss"].includes(user.role_id) || !user.permissions.includes("customer.import")) {
    throw new Error("无权导入客户");
  }
}

async function allowedAssignees(user: SessionUser) {
  const supabase = getSupabaseAdminClient();
  let allowedUsernames: Set<string> | null = null;
  if (user.role_id === "manager") {
    allowedUsernames = await getDirectReportUsernames(supabase, user.username, user.team_name);
    allowedUsernames.add(user.username);
  }
  const { data, error } = await supabase.from("users").select("id,username,display_name,team_name").eq("is_active", true);
  if (error) throw error;
  return (data || []).filter((person) => !allowedUsernames || allowedUsernames.has(person.username));
}

export async function buildImportPreview(
  user: SessionUser,
  filename: string,
  headers: string[],
  rawRows: Record<string, string>[],
  mapping: ImportMapping,
): Promise<ImportPreviewResponse> {
  const supabase = getSupabaseAdminClient();
  const [assignees, customersResult] = await Promise.all([
    allowedAssignees(user),
    supabase.from("customers").select("id,name,phone,phone_normalized,owner,stage,pool"),
  ]);
  if (customersResult.error) throw customersResult.error;
  const assigneeByName = new Map(assignees.flatMap((person) => [[person.username.toLowerCase(), person], [person.display_name.toLowerCase(), person]]));
  const duplicateByPhone = new Map((customersResult.data || []).map((customer) => [
    customer.phone_normalized || normalizeImportPhone(customer.phone),
    { id: customer.id, name: customer.name, owner: customer.owner || "未分配", stage: customer.stage, pool: customer.pool },
  ]));
  const filePhones = new Set<string>();

  const rows: ImportPreviewRow[] = rawRows.map((rawData, index) => {
    const read = (field: ImportField) => mapping[field] ? String(rawData[mapping[field]] || "").trim() : "";
    const phone = read("phone");
    const normalizedPhone = normalizeImportPhone(phone);
    const amount = parseAmount(read("amount"));
    const createdAt = parseDate(read("createdAt"));
    const ownerInput = read("owner");
    const owner = ownerInput ? assigneeByName.get(ownerInput.toLowerCase()) : undefined;
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!phone) errors.push("手机号为空");
    else if (normalizedPhone.length < 7 || normalizedPhone.length > 15) errors.push("手机号格式明显不对");
    if (amount.error) errors.push(amount.error);
    if (createdAt.error) errors.push(createdAt.error);
    if (ownerInput && !owner) warnings.push("负责人未匹配，将进入公海/待分配");
    const duplicate = normalizedPhone ? duplicateByPhone.get(normalizedPhone) || null : null;
    if (normalizedPhone && filePhones.has(normalizedPhone) && !duplicate) errors.push("文件内手机号重复");
    if (normalizedPhone) filePhones.add(normalizedPhone);
    return {
      rowNumber: index + 2,
      rawData,
      customer: {
        name: read("name") || "未命名客户",
        phone,
        normalizedPhone,
        ownerInput,
        owner: owner?.username || null,
        ownerId: owner?.id || null,
        teamName: owner?.team_name || null,
        ownerMatched: Boolean(owner),
        source: read("source") || "表格导入",
        requestedAmount: amount.value,
        note: read("note"),
        createdAt: createdAt.value,
        product: read("product"),
      },
      status: errors.length ? "error" : duplicate ? "duplicate" : "ready",
      errors,
      warnings,
      duplicate,
    };
  });
  const duplicateCount = rows.filter((row) => row.status === "duplicate").length;
  const errorCount = rows.filter((row) => row.status === "error").length;
  return {
    filename,
    headers,
    suggestedMapping: suggestImportMapping(headers),
    mapping,
    rows,
    summary: {
      totalCount: rows.length,
      readyCount: rows.length - duplicateCount - errorCount,
      duplicateCount,
      errorCount,
      skippedCount: duplicateCount + errorCount,
    },
  };
}
