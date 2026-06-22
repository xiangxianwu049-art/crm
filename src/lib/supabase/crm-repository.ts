import type { Customer } from "@/lib/crm-data";
import type { AiSalesAnalysis } from "@/lib/ai-sales-assistant";
import type { CrmLog } from "@/lib/crm-logs";
import type { CustomerRow, Database } from "./database.types";

export type FollowRecord = { id: string; action: string; note: string; user: string; time: string; method?: string; result?: string; nextFollowAt?: string };
export type DirectoryUser = { id: string; username: string; displayName: string; roleId: string; teamName: string; managerUsername?: string; active: boolean };
export type DirectoryRole = { id: string; name: string };
export type DirectoryPermission = { id: string; name: string; description: string };
export type RolePermission = { roleId: string; permissionId: string };
export type CustomerAssignee = { id: string; username: string; displayName: string; teamName: string; roleId: string; managerUsername?: string };

function customerToRow(customer: Customer): Omit<CustomerRow, "created_at" | "updated_at"> {
  return {
    id: customer.id, name: customer.name, company: customer.company, phone: customer.phone, product: customer.product,
    value: customer.value, requested_amount: customer.requestedAmount ?? null, stage: customer.stage, owner: customer.owner, owner_id: customer.ownerId || null, team_name: customer.teamName || null, days: customer.days, level: customer.level, pool: customer.pool,
    reassign_reason: customer.reassignReason || null, created_by: customer.createdBy || null,
    next_follow_at: customer.nextFollowAt || null, source: customer.source || null, created_date: customer.createdAt || null,
    lost_days: customer.lostDays || 0, wechat: customer.wechat || null, occupation: customer.occupation || null,
    provident_fund: customer.providentFund || null, monthly_income: customer.monthlyIncome || null,
    total_debt: customer.totalDebt || null, online_loan: customer.onlineLoan || null, credit_card_debt: customer.creditCardDebt || null,
    inquiry_count: customer.inquiryCount || 0, tags: customer.tags || [],
  };
}

function customerToUpdateRow(customer: Customer) {
  const row = customerToRow(customer);
  delete (row as Partial<typeof row>).created_by;
  return row;
}

function rowToCustomer(row: CustomerRow): Customer {
  return {
    id: row.id, name: row.name, company: row.company, phone: row.phone, product: row.product, value: row.value,
    requestedAmount: row.requested_amount ?? undefined,
    stage: row.stage, owner: row.owner || "未分配", ownerId: row.owner_id || undefined, teamName: row.team_name || undefined, days: row.days, level: row.level, pool: row.pool,
    reassignReason: row.reassign_reason || undefined, createdBy: row.created_by || undefined,
    nextFollowAt: row.next_follow_at || undefined, source: row.source || undefined, createdAt: row.created_date || undefined,
    lastFollowAt: row.last_follow_at || undefined, lastFollowSummary: row.last_follow_summary || undefined, leadFollowStatus: row.lead_follow_status || undefined,
    currentOwnerAssignedAt: row.current_owner_assigned_at || undefined, currentOwnerAssignedBy: row.current_owner_assigned_by || undefined,
    currentOwnerFollowedAt: row.current_owner_followed_at || undefined,
    lostDays: row.lost_days, wechat: row.wechat || undefined, occupation: row.occupation || undefined,
    providentFund: row.provident_fund || undefined, monthlyIncome: row.monthly_income || undefined,
    totalDebt: row.total_debt || undefined, onlineLoan: row.online_loan || undefined, creditCardDebt: row.credit_card_debt || undefined,
    inquiryCount: row.inquiry_count, tags: row.tags,
  };
}

export async function fetchCustomers() {
  const response = await fetch("/api/customers");
  const result = await response.json() as { customers?: CustomerRow[]; message?: string };
  if (!response.ok || !result.customers) throw new Error(result.message || "读取客户失败");
  return result.customers.map(rowToCustomer);
}

export async function insertCustomer(customer: Customer) {
  const response = await fetch("/api/customers", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(customerToRow(customer)),
  });
  const result = await response.json() as { customer?: CustomerRow; message?: string };
  if (!response.ok || !result.customer) throw new Error(result.message || "录入客户失败");
  return rowToCustomer(result.customer);
}

export async function updateCustomer(customer: Customer) {
  const response = await fetch(`/api/customers/${customer.id}`, {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(customerToUpdateRow(customer)),
  });
  const result = await response.json() as { customer?: CustomerRow; message?: string };
  if (!response.ok || !result.customer) throw new Error(result.message || "更新客户失败");
  return rowToCustomer(result.customer);
}

export async function deleteCustomer(customerId: string) {
  const response = await fetch(`/api/customers/${customerId}`, { method: "DELETE" });
  if (!response.ok) {
    const result = await response.json() as { message?: string };
    throw new Error(result.message || "删除客户失败");
  }
}

export async function replaceCustomers(customers: Customer[]) {
  await Promise.all(customers.map(updateCustomer));
}

export async function fetchCustomerAssignees(): Promise<CustomerAssignee[]> {
  if (customerAssigneesCache) return customerAssigneesCache;
  customerAssigneesCache = fetchCustomerAssigneesUncached().catch((error) => {
    customerAssigneesCache = null;
    throw error;
  });
  return customerAssigneesCache;
}

let customerAssigneesCache: Promise<CustomerAssignee[]> | null = null;

async function fetchCustomerAssigneesUncached(): Promise<CustomerAssignee[]> {
  const response = await fetch("/api/customer-assignees");
  const result = await response.json() as { users?: { id: string; username: string; display_name: string; team_name: string | null; role_id: string; manager_username: string | null }[]; message?: string };
  if (!response.ok || !result.users) throw new Error(result.message || "读取可分配员工失败");
  return result.users.map((user) => ({ id: user.id, username: user.username, displayName: user.display_name, teamName: user.team_name || "未分组", roleId: user.role_id, managerUsername: user.manager_username || undefined }));
}

export async function fetchFollowRecords(customerId: string): Promise<FollowRecord[]> {
  const response = await fetch(`/api/follow-records?customerId=${encodeURIComponent(customerId)}`);
  const result = await response.json() as { records?: Database["public"]["Tables"]["follow_records"]["Row"][]; message?: string };
  if (!response.ok || !result.records) throw new Error(result.message || "读取跟进记录失败");
  return result.records.map((row) => ({
    id: row.id,
    action: row.action,
    note: row.content || row.note,
    user: row.operator || row.user_name,
    time: new Date(row.created_at).toLocaleString("zh-CN", { hour12: false }),
    method: row.method || row.action,
    result: row.result || undefined,
    nextFollowAt: row.next_follow_at || undefined,
  }));
}

export async function fetchAllFollowRecords() {
  const [response, customers] = await Promise.all([fetch("/api/follow-records"), fetchCustomers()]);
  const result = await response.json() as { records?: Database["public"]["Tables"]["follow_records"]["Row"][]; message?: string };
  if (!response.ok || !result.records) throw new Error(result.message || "读取跟进记录失败");
  const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
  return result.records.map((row) => {
    const customer = customerMap.get(row.customer_id);
    return {
      id: row.id,
      customerId: row.customer_id,
      customer: customer?.name || "未知客户",
      company: customer?.company || "个人客户",
      owner: customer?.owner || row.user_name,
      method: row.action,
      content: row.note,
      next: customer?.nextFollowAt || "待设置",
      date: new Date(row.created_at).toLocaleString("zh-CN", { hour12: false }),
    };
  });
}

export async function insertFollowRecord(customerId: string, record: FollowRecord, nextFollowAt?: string | null, classification?: { method: string; result: string }) {
  const response = await fetch("/api/follow-records", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: record.id, customerId, action: record.action, note: record.note, nextFollowAt: nextFollowAt || null, method: classification?.method, result: classification?.result }),
  });
  if (!response.ok) {
    const result = await response.json() as { message?: string };
    throw new Error(result.message || "提交跟进记录失败");
  }
}

export async function fetchCustomerNote(customerId: string) {
  const response = await fetch(`/api/customer-notes?customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" });
  const result = await response.json() as { note?: string; tableReady?: boolean; message?: string };
  if (!response.ok) throw new Error(result.message || "读取客户备注失败");
  return { content: result.note || "", tableReady: result.tableReady !== false };
}

export async function upsertCustomerNote(customerId: string, content: string) {
  const response = await fetch("/api/customer-notes", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ customerId, content }),
  });
  if (!response.ok) {
    const result = await response.json() as { message?: string };
    throw new Error(result.message || "保存客户备注失败");
  }
}

export async function fetchLogs(): Promise<CrmLog[]> {
  const response = await fetch("/api/operation-logs");
  const result = await response.json() as { logs?: Database["public"]["Tables"]["operation_logs"]["Row"][]; message?: string };
  if (!response.ok || !result.logs) throw new Error(result.message || "读取操作日志失败");
  return result.logs.map((row) => ({ id: row.id, customerId: row.customer_id || "", customerName: row.customer_name, operator: row.operator, action: row.action, reason: row.reason || undefined, time: new Date(row.created_at).toLocaleString("zh-CN", { hour12: false }) }));
}

export async function insertLog(log: Omit<CrmLog, "id" | "time">) {
  const response = await fetch("/api/operation-logs", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(log),
  });
  if (!response.ok) {
    const result = await response.json() as { message?: string };
    throw new Error(result.message || "写入日志失败");
  }
}

export async function fetchAiAnalyses(customerId: string): Promise<AiSalesAnalysis[]> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`/api/ai/analyze-customer?customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" });
      const result = await response.json() as { analyses?: AiSalesAnalysis[]; message?: string };
      if (!response.ok || !result.analyses) throw new Error(result.message || "读取 AI 分析失败");
      return result.analyses;
    } catch (error) {
      if (attempt === 1 || !(error instanceof TypeError)) throw error;
    }
  }
  throw new Error("读取 AI 分析失败");
}

export async function fetchDirectory() {
  const response = await fetch("/api/directory");
  const directory = await response.json() as {
    message?: string;
    hierarchyReady?: boolean;
    users: { id: string; username: string; display_name: string; role_id: string; team_name: string | null; manager_username: string | null; is_active: boolean }[];
    roles: { id: string; name: string }[];
    permissions: { id: string; name: string; description: string | null }[];
    rolePermissions: { role_id: string; permission_id: string }[];
  };
  if (!response.ok) throw new Error(directory.message || "读取员工与角色失败");
  return {
    users: directory.users.map((row): DirectoryUser => ({ id: row.id, username: row.username, displayName: row.display_name, roleId: row.role_id, teamName: row.team_name || "未分组", managerUsername: row.manager_username || undefined, active: row.is_active })),
    roles: directory.roles.map((row): DirectoryRole => ({ id: row.id, name: row.name })),
    permissions: directory.permissions.map((row): DirectoryPermission => ({ id: row.id, name: row.name, description: row.description || "" })),
    rolePermissions: directory.rolePermissions.map((row): RolePermission => ({ roleId: row.role_id, permissionId: row.permission_id })),
    hierarchyReady: directory.hierarchyReady !== false,
  };
}
