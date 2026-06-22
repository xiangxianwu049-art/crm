import "server-only";

import { getFollowUpRemindersForUser } from "./follow-up-reminders";
import { getLeakFollowStats } from "./leak-follow-stats";
import { getDirectReportUsernames, isCustomerManageableByUser, isCustomerVisibleToUser } from "./organization-server";
import { getSupabaseAdminClient } from "./supabase/server-client";
import type { CustomerRow } from "./supabase/database.types";

export type CustomerListUser = {
  id: string;
  username: string;
  display_name: string;
  role_id: string;
  team_name: string | null;
  permissions: string[];
};

export type CustomerListFilters = {
  view: "mine" | "manage";
  workspaceView: string;
  businessView: string;
  name: string;
  phone: string;
  owner: string;
  stage: string;
  source: string;
  followStatus: string;
  riskStatus: string;
  tag: string;
  createdFrom: string;
  createdTo: string;
  lastFollowFrom: string;
  lastFollowTo: string;
  minDays: number | null;
  note: string;
  customerNote: string;
  followNote: string;
  minAmount: number | null;
  maxAmount: number | null;
  sort: "created_at" | "last_follow_at" | "days" | "requested_amount";
  direction: "asc" | "desc";
  page: number;
  pageSize: number;
};

type ListCustomer = CustomerRow & { note_content?: string; follow_count?: number; latest_follow_content?: string };
type ListCustomerWithOwnerFollow = ListCustomer & { is_unfollowed_by_current_owner?: boolean };
const CUSTOMER_LIST_COLUMN_NAMES = [
  "id", "name", "company", "phone", "phone_normalized", "product", "value", "requested_amount",
  "stage", "owner", "owner_id", "team_name", "days", "level", "pool", "reassign_reason",
  "created_by", "next_follow_at", "source", "created_date", "created_at", "updated_at",
  "last_follow_at", "last_follow_summary", "lead_follow_status", "lost_days", "wechat",
  "occupation", "provident_fund", "monthly_income", "total_debt", "online_loan",
  "credit_card_debt", "inquiry_count", "tags", "current_owner_assigned_at",
  "current_owner_assigned_by", "current_owner_followed_at",
];
const optionalListColumns = new Set(["current_owner_assigned_at", "current_owner_assigned_by", "current_owner_followed_at"]);

function missingCustomerColumn(error: { message?: string } | null) {
  const match = error?.message?.match(/Could not find the '([^']+)' column of 'customers'/);
  const column = match?.[1];
  return column && optionalListColumns.has(column) ? column : null;
}

function text(value: string | null | undefined) {
  return (value || "").toLowerCase();
}

function amount(row: CustomerRow) {
  if (typeof row.requested_amount === "number") return row.requested_amount;
  return Number(row.value.replace(/[^\d.]/g, "")) || 0;
}

function time(value: string | null | undefined) {
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseCustomerListFilters(url: string): CustomerListFilters {
  const params = new URL(url).searchParams;
  const numberParam = (name: string) => {
    const value = params.get(name);
    if (!value?.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const sort = params.get("sort");
  const pageSize = Math.min(100, Math.max(10, Number(params.get("pageSize")) || 20));
  return {
    view: params.get("view") === "mine" ? "mine" : "manage",
    workspaceView: params.get("workspaceView")?.trim() || "",
    businessView: params.get("businessView")?.trim() || "",
    name: params.get("name")?.trim() || "",
    phone: params.get("phone")?.trim() || "",
    owner: params.get("owner")?.trim() || "",
    stage: params.get("stage")?.trim() || "",
    source: params.get("source")?.trim() || "",
    followStatus: params.get("followStatus")?.trim() || "",
    riskStatus: params.get("riskStatus")?.trim() || "",
    tag: params.get("tag")?.trim() || "",
    createdFrom: params.get("createdFrom")?.trim() || "",
    createdTo: params.get("createdTo")?.trim() || "",
    lastFollowFrom: params.get("lastFollowFrom")?.trim() || "",
    lastFollowTo: params.get("lastFollowTo")?.trim() || "",
    minDays: numberParam("minDays"),
    note: params.get("note")?.trim() || "",
    customerNote: params.get("customerNote")?.trim() || "",
    followNote: params.get("followNote")?.trim() || "",
    minAmount: numberParam("minAmount"),
    maxAmount: numberParam("maxAmount"),
    sort: ["last_follow_at", "days", "requested_amount"].includes(sort || "") ? sort as CustomerListFilters["sort"] : "created_at",
    direction: params.get("direction") === "asc" ? "asc" : "desc",
    page: Math.max(1, Number(params.get("page")) || 1),
    pageSize,
  };
}

export async function visibleCustomers(user: CustomerListUser) {
  const supabase = getSupabaseAdminClient();
  let columns = [...CUSTOMER_LIST_COLUMN_NAMES];
  let rows: CustomerRow[] = [];
  while (true) {
    const { data, error } = await supabase.from("customers").select(columns.join(","));
    if (!error) {
      rows = data as unknown as CustomerRow[];
      break;
    }
    const missingColumn = missingCustomerColumn(error);
    if (!missingColumn) throw error;
    columns = columns.filter((column) => column !== missingColumn);
  }
  if (user.role_id === "admin" || user.role_id === "boss") return rows;
  const reports = user.role_id === "manager"
    ? await getDirectReportUsernames(supabase, user.username, user.team_name)
    : new Set<string>();
  return rows.filter((customer) => isCustomerVisibleToUser(customer, user, reports, {
    includeOpenSea: true,
    includeTeamReassign: true,
  }));
}

export async function filteredCustomers(user: CustomerListUser, filters: CustomerListFilters, ids?: string[]) {
  const supabase = getSupabaseAdminClient();
  let rows = await visibleCustomers(user);
  if (filters.view === "mine") {
    rows = rows.filter((customer) =>
      [user.username, user.display_name].includes(customer.owner || "")
      && (customer.pool === "mine" || customer.pool === "important"),
    );
  }
  if (filters.workspaceView) {
    const reports = user.role_id === "manager"
      ? await getDirectReportUsernames(supabase, user.username, user.team_name)
      : new Set<string>();
    rows = rows.filter((customer) => {
      const ownScope = [user.username, user.display_name].includes(customer.owner || "");
      const subordinateScope = user.role_id === "admin" || user.role_id === "boss"
        ? !ownScope
        : Boolean(customer.owner && reports.has(customer.owner));
      const teamReassignScope = user.role_id === "admin" || user.role_id === "boss"
        ? true
        : customer.team_name === user.team_name || subordinateScope;
      const important = customer.pool === "important" || customer.level === "A";
      const needsReassign = customer.pool === "reassign" || !customer.owner || customer.owner === "未分配";
      if (filters.workspaceView === "mine") return (customer.pool === "mine" || customer.pool === "important") && ownScope;
      if (filters.workspaceView === "important") return important && ownScope;
      if (filters.workspaceView === "reassign") return needsReassign;
      if (filters.workspaceView === "teamMine") return customer.pool === "mine" && subordinateScope;
      if (filters.workspaceView === "teamImportant") return customer.level === "A" && subordinateScope;
      if (filters.workspaceView === "teamReassign") return customer.pool === "reassign" && teamReassignScope && !ownScope;
      if (filters.workspaceView === "openSea") return customer.pool === "openSea";
      if (filters.workspaceView === "publicPool") return customer.pool === "publicPool";
      return true;
    });
  }
  if (ids?.length) {
    const selected = new Set(ids);
    rows = rows.filter((customer) => selected.has(customer.id));
  }

  const needsTextJoins = Boolean(filters.note || filters.customerNote || filters.followNote || ["appointed", "signed", "duplicate"].includes(filters.businessView));
  const customerIds = rows.map((customer) => customer.id);
  const notes = customerIds.length
    ? await supabase.from("customer_notes").select("customer_id,content").in("customer_id", needsTextJoins ? customerIds : customerIds.slice(0, Math.max(filters.pageSize, 100)))
    : { data: [], error: null };
  if (notes.error) throw notes.error;
  const noteById = new Map((notes.data || []).map((note) => [note.customer_id, note.content]));
  const follows = customerIds.length
    ? await supabase.from("follow_records").select("customer_id,content,note,created_at").in("customer_id", needsTextJoins ? customerIds : customerIds.slice(0, Math.max(filters.pageSize, 100))).order("created_at", { ascending: false }).limit(Math.min(needsTextJoins ? 10_000 : 2_000, customerIds.length * 40))
    : { data: [], error: null };
  if (follows.error) throw follows.error;
  const followCountById = new Map<string, number>();
  const latestFollowById = new Map<string, string>();
  (follows.data || []).forEach((follow) => {
    followCountById.set(follow.customer_id, (followCountById.get(follow.customer_id) || 0) + 1);
    if (!latestFollowById.has(follow.customer_id)) latestFollowById.set(follow.customer_id, follow.content || follow.note || "");
  });

  let result: ListCustomer[] = rows.map((row) => ({
    ...row,
    note_content: noteById.get(row.id) || "",
    follow_count: followCountById.get(row.id) || 0,
    latest_follow_content: latestFollowById.get(row.id) || row.last_follow_summary || "",
  }));
  if (filters.businessView) {
    const phoneCount = new Map<string, number>();
    result.forEach((row) => {
      const key = (row.phone_normalized || row.phone || "").replace(/\D/g, "");
      if (key) phoneCount.set(key, (phoneCount.get(key) || 0) + 1);
    });
    result = result.filter((row) => {
      const followText = text(`${row.latest_follow_content} ${row.last_follow_summary}`);
      const noteText = text(row.note_content);
      const combined = `${followText} ${noteText}`;
      const duplicateKey = (row.phone_normalized || row.phone || "").replace(/\D/g, "");
      if (filters.businessView === "mine") return row.pool === "mine";
      if (filters.businessView === "important") return row.pool === "important" || row.level === "A";
      if (filters.businessView === "openSea") return row.pool === "openSea";
      if (filters.businessView === "reassign") return row.pool === "reassign";
      if (filters.businessView === "appointed") return ["已约面谈", "已到店", "已到现场", "客户到现场"].some((keyword) => combined.includes(keyword));
      if (filters.businessView === "application") return ["银行进件", "审批中", "已批复", "放款成功", "贷后维护"].includes(row.stage);
      if (filters.businessView === "signed") return row.stage === "已批复" || combined.includes("已签约") || combined.includes("签约");
      if (filters.businessView === "loaned") return row.stage === "放款成功" || row.stage === "贷后维护";
      if (filters.businessView === "duplicate") return Boolean(duplicateKey && (phoneCount.get(duplicateKey) || 0) > 1);
      return true;
    });
  }
  if (filters.name) result = result.filter((row) => text(row.name).includes(text(filters.name)));
  if (filters.phone) result = result.filter((row) => text(row.phone).includes(text(filters.phone)) || text(row.phone_normalized).includes(text(filters.phone)));
  if (filters.owner) result = result.filter((row) => row.owner === filters.owner);
  if (filters.stage) result = result.filter((row) => row.stage === filters.stage);
  if (filters.source) result = result.filter((row) => text(row.source).includes(text(filters.source)));
  if (filters.followStatus) result = result.filter((row) => row.lead_follow_status === filters.followStatus);
  if (filters.tag) result = result.filter((row) => (row.tags || []).includes(filters.tag));
  if (filters.riskStatus) {
    const followup = await getFollowUpRemindersForUser(user);
    const leakStats = await getLeakFollowStats(user, 200);
    const riskIds = new Set<string>();
    const add = (ids: string[]) => ids.forEach((id) => riskIds.add(id));
    if (["followup", "today"].includes(filters.riskStatus)) add(followup.today.map((item) => item.customerId));
    if (["followup", "overdue"].includes(filters.riskStatus)) add(followup.overdue.map((item) => item.customerId));
    if (["followup", "inactive"].includes(filters.riskStatus)) add(followup.inactiveThreeDays.map((item) => item.customerId));
    if (["leak", "dayOneLeak"].includes(filters.riskStatus)) add(leakStats.dayOneLeaks.map((item) => item.customerId));
    if (["leak", "dayTwoThreeLeak"].includes(filters.riskStatus)) add(leakStats.dayTwoThree.filter((item) => !item.morningDone || !item.eveningDone).map((item) => item.customerId));
    if (["leak", "dayFourReassign"].includes(filters.riskStatus)) add(leakStats.dayFourReassign.map((item) => item.customerId));
    result = result.filter((row) => riskIds.has(row.id));
  }
  if (filters.createdFrom) result = result.filter((row) => time(row.created_at) >= time(`${filters.createdFrom}T00:00:00`));
  if (filters.createdTo) result = result.filter((row) => time(row.created_at) <= time(`${filters.createdTo}T23:59:59`));
  if (filters.lastFollowFrom) result = result.filter((row) => time(row.last_follow_at) >= time(`${filters.lastFollowFrom}T00:00:00`));
  if (filters.lastFollowTo) result = result.filter((row) => time(row.last_follow_at) <= time(`${filters.lastFollowTo}T23:59:59`));
  if (filters.minDays !== null) result = result.filter((row) => row.days >= filters.minDays!);
  if (filters.note) result = result.filter((row) => text(row.note_content).includes(text(filters.note)) || text(row.latest_follow_content).includes(text(filters.note)) || text(row.last_follow_summary).includes(text(filters.note)));
  if (filters.customerNote) result = result.filter((row) => text(row.note_content).includes(text(filters.customerNote)));
  if (filters.followNote) result = result.filter((row) => text(row.latest_follow_content).includes(text(filters.followNote)) || text(row.last_follow_summary).includes(text(filters.followNote)));
  if (filters.minAmount !== null) result = result.filter((row) => amount(row) >= filters.minAmount!);
  if (filters.maxAmount !== null) result = result.filter((row) => amount(row) <= filters.maxAmount!);

  const multiplier = filters.direction === "asc" ? 1 : -1;
  result.sort((a, b) => {
    if (filters.sort === "days") return (a.days - b.days) * multiplier;
    if (filters.sort === "requested_amount") return (amount(a) - amount(b)) * multiplier;
    if (filters.sort === "last_follow_at") return (time(a.last_follow_at) - time(b.last_follow_at)) * multiplier;
    return (time(a.created_at) - time(b.created_at)) * multiplier;
  });
  return await withCurrentOwnerFollowStatus(supabase, result);
}

async function withCurrentOwnerFollowStatus(supabase: ReturnType<typeof getSupabaseAdminClient>, rows: ListCustomer[]): Promise<ListCustomerWithOwnerFollow[]> {
  const targets = rows.filter((row) => row.owner && !["未分配", "null"].includes(row.owner));
  if (!targets.length) return rows.map((row) => ({ ...row, is_unfollowed_by_current_owner: false }));
  const targetIds = targets.map((row) => row.id);
  const customerById = new Map(targets.map((row) => [row.id, row]));
  const owners = [...new Set(targets.map((row) => row.owner).filter(Boolean) as string[])];
  const { data: users } = owners.length
    ? await supabase.from("users").select("username,display_name").in("username", owners)
    : { data: [] };
  const ownerDisplayName = new Map((users || []).map((item) => [item.username, item.display_name]));
  const { data, error } = await supabase
    .from("follow_records")
    .select("customer_id,operator,user_name,created_at")
    .in("customer_id", targetIds)
    .order("created_at", { ascending: false })
    .limit(Math.min(10_000, targetIds.length * 50));
  if (error) throw error;
  const followedCustomerIds = new Set<string>();
  for (const record of data || []) {
    const customer = customerById.get(record.customer_id);
    if (!customer?.owner) continue;
    const assignedAt = customer.current_owner_assigned_at || customer.created_at;
    const recordTime = time(record.created_at);
    const acceptedOperators = new Set([customer.owner, ownerDisplayName.get(customer.owner)].filter(Boolean));
    if ((acceptedOperators.has(record.operator || "") || acceptedOperators.has(record.user_name || "")) && recordTime >= time(assignedAt)) {
      followedCustomerIds.add(customer.id);
    }
  }
  return rows.map((row) => {
    const hasOwner = Boolean(row.owner && !["未分配", "null"].includes(row.owner));
    const followedAt = row.current_owner_followed_at;
    return {
      ...row,
      is_unfollowed_by_current_owner: hasOwner && !followedAt && !followedCustomerIds.has(row.id),
    };
  });
}

export async function editableCustomers(user: CustomerListUser, customers: CustomerRow[]) {
  if (user.role_id === "admin" || user.role_id === "boss") return customers;
  const reports = user.role_id === "manager"
    ? await getDirectReportUsernames(getSupabaseAdminClient(), user.username, user.team_name)
    : new Set<string>();
  return customers.filter((customer) => isCustomerManageableByUser(customer, user, reports));
}
