"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { CustomerTable } from "./customer-table";
import { Icon } from "./icon";
import { lifecycleStages, type Customer } from "@/lib/crm-data";
import { useAuth } from "@/lib/auth";
import { fetchCustomerAssignees, type CustomerAssignee } from "@/lib/supabase/crm-repository";

export type EnhancedCustomerListView = "mine" | "manage" | "important" | "reassign" | "teamMine" | "teamImportant" | "teamReassign" | "openSea" | "publicPool";
type ApiCustomer = {
  id: string; name: string; company: string; phone: string; product: string; value: string;
  requested_amount?: number | null; stage: string; owner: string | null; owner_id: string | null; team_name: string | null;
  days: number; level: string; pool: Customer["pool"]; reassign_reason: string | null; created_by: string | null;
  next_follow_at: string | null; source: string | null; created_date: string | null; lost_days: number;
  last_follow_at?: string | null; last_follow_summary?: string | null; lead_follow_status?: string | null;
  current_owner_assigned_at?: string | null; current_owner_assigned_by?: string | null; current_owner_followed_at?: string | null; is_unfollowed_by_current_owner?: boolean | null;
  note_content?: string | null; latest_follow_content?: string | null; follow_count?: number | null;
  tags?: string[] | null; created_at: string;
};

type Filters = {
  businessView: string;
  name: string; phone: string; owner: string; stage: string; source: string; followStatus: string; riskStatus: string; tag: string;
  createdFrom: string; createdTo: string; lastFollowFrom: string; lastFollowTo: string;
  minDays: string; note: string; customerNote: string; followNote: string; minAmount: string; maxAmount: string;
};

const emptyFilters: Filters = {
  businessView: "",
  name: "", phone: "", owner: "", stage: "", source: "", followStatus: "", riskStatus: "", tag: "",
  createdFrom: "", createdTo: "", lastFollowFrom: "", lastFollowTo: "",
  minDays: "", note: "", customerNote: "", followNote: "", minAmount: "", maxAmount: "",
};
function toCustomer(row: ApiCustomer): Customer {
  return {
    id: row.id, name: row.name, company: row.company, phone: row.phone, product: row.product, value: row.value,
    requestedAmount: row.requested_amount ?? undefined, stage: row.stage, owner: row.owner || "未分配",
    ownerId: row.owner_id || undefined, teamName: row.team_name || undefined, days: row.days, level: row.level,
    pool: row.pool, reassignReason: row.reassign_reason || undefined, createdBy: row.created_by || undefined,
    nextFollowAt: row.next_follow_at || undefined, source: row.source || undefined, createdAt: row.created_at,
    lostDays: row.lost_days, lastFollowAt: row.last_follow_at || undefined,
    lastFollowSummary: row.latest_follow_content || row.last_follow_summary || undefined, leadFollowStatus: row.lead_follow_status || undefined,
    currentOwnerAssignedAt: row.current_owner_assigned_at || undefined, currentOwnerAssignedBy: row.current_owner_assigned_by || undefined,
    currentOwnerFollowedAt: row.current_owner_followed_at || undefined, isUnfollowedByCurrentOwner: Boolean(row.is_unfollowed_by_current_owner),
    noteContent: row.note_content || undefined, followCount: row.follow_count || 0, tags: row.tags || [],
  };
}

const listTitles: Record<EnhancedCustomerListView, string> = {
  mine: "客户列表",
  manage: "客户管理列表",
  important: "重要客户列表",
  reassign: "再分配客户列表",
  teamMine: "团队我的客户列表",
  teamImportant: "团队重要客户列表",
  teamReassign: "团队再分配客户列表",
  openSea: "公海客户列表",
  publicPool: "公共池客户列表",
};

const searchShellStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto auto",
  alignItems: "center",
  gap: 8,
  width: "100%",
  minWidth: 0,
  marginTop: 12,
  padding: "8px 10px",
  border: "1px solid #e1e7ef",
  borderRadius: 10,
  background: "#fff",
  boxShadow: "0 2px 7px rgba(23, 32, 54, 0.04)",
};

const searchFieldStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  minWidth: 0,
  width: "100%",
  height: 34,
  padding: "0 10px",
  border: "1px solid #dfe5ee",
  borderRadius: 7,
  background: "#fff",
  color: "#8b95a7",
};

const searchInputStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  width: "100%",
  height: 32,
  margin: 0,
  padding: "0 0 0 8px",
  border: 0,
  outline: 0,
  background: "transparent",
  color: "#273247",
  fontSize: 11,
  lineHeight: "32px",
};

const searchButtonStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  width: "auto",
  height: 34,
  margin: 0,
  padding: "0 12px",
  border: "1px solid #dfe5ee",
  borderRadius: 7,
  background: "#fff",
  boxShadow: "none",
  color: "#344056",
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1,
  whiteSpace: "nowrap",
};

export function EnhancedCustomerList({ view, onRowsChange }: { view: EnhancedCustomerListView; onRowsChange?: (rows: Customer[]) => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [rows, setRows] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState("created_at");
  const [direction, setDirection] = useState("desc");
  const [selected, setSelected] = useState<string[]>([]);
  const [assignees, setAssignees] = useState<CustomerAssignee[]>([]);
  const [batchOwner, setBatchOwner] = useState("");
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assigningCustomer, setAssigningCustomer] = useState<Customer | null>(null);
  const [batchReason, setBatchReason] = useState("批量分配客户");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [onlyUnfollowed, setOnlyUnfollowed] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ view: view === "mine" ? "mine" : "manage", page: String(page), pageSize: String(pageSize), sort, direction });
    if (!["mine", "manage"].includes(view)) params.set("workspaceView", view);
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    return params.toString();
  }, [direction, filters, page, pageSize, sort, view]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/customers/list?${query}`, { cache: "no-store" });
      const result = await response.json() as { customers?: ApiCustomer[]; total?: number; message?: string };
      if (!response.ok || !result.customers) throw new Error(result.message || "读取客户列表失败");
      const nextRows = result.customers.map(toCustomer);
      setRows(nextRows);
      onRowsChange?.(nextRows);
      setTotal(result.total || 0);
      setSelected([]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "读取客户列表失败");
    } finally {
      setLoading(false);
    }
  }, [onRowsChange, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (!user?.permissions.includes("customer.assign")) return;
    void fetchCustomerAssignees().then((people) => {
      setAssignees(people);
      setBatchOwner((current) => current || people[0]?.username || "");
    });
  }, [user?.permissions]);
  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("crm-customers-updated", refresh);
    return () => window.removeEventListener("crm-customers-updated", refresh);
  }, [load]);

  function applyFilters() {
    const keyword = searchKeyword.trim();
    setPage(1);
    setFilters({
      ...draft,
      name: keyword && !/^\d+$/.test(keyword) ? keyword : "",
      phone: keyword && /^\d+$/.test(keyword) ? keyword : "",
    });
  }

  function resetFilters() {
    setDraft(emptyFilters);
    setFilters(emptyFilters);
    setSearchKeyword("");
    setOnlyUnfollowed(false);
    setPage(1);
  }

  async function batch(action: "assign" | "openSea" | "important" | "cancelImportant" | "delete", options: { owner?: string; reason?: string } = {}) {
    if (!selected.length) return;
    let nextFollowAt = "";
    if (action === "important") {
      nextFollowAt = window.prompt("请输入统一的下次跟进时间，例如：2026-06-20 10:00")?.trim() || "";
      if (!nextFollowAt) return;
    }
    if (action === "delete" && !window.confirm(`确认删除已选择的 ${selected.length} 位客户？`)) return;
    if (action === "openSea" && !window.confirm(`确认将已选择的 ${selected.length} 位客户转入公海？`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/customers/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: selected, action, owner: options.owner || batchOwner, nextFollowAt, reason: options.reason }),
      });
      const result = await response.json() as { count?: number; message?: string };
      if (!response.ok) throw new Error(result.message || "批量操作失败");
      setNotice(`批量操作成功，共处理 ${result.count || selected.length} 位客户。`);
      await load();
      window.dispatchEvent(new Event("crm-customers-updated"));
    } catch (batchError) {
      setError(batchError instanceof Error ? batchError.message : "批量操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBatchAssign() {
    if (!batchOwner) {
      setError("请选择负责人");
      return;
    }
    await batch("assign", { owner: batchOwner, reason: batchReason.trim() || "批量分配客户" });
    setAssignModalOpen(false);
  }

  async function confirmSingleAssign() {
    if (!assigningCustomer) return;
    if (!batchOwner) {
      setError("请选择负责人");
      return;
    }
    setSelected([assigningCustomer.id]);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/customers/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [assigningCustomer.id], action: "assign", owner: batchOwner, reason: batchReason.trim() || "分配客户" }),
      });
      const result = await response.json() as { count?: number; message?: string };
      if (!response.ok) throw new Error(result.message || "分配客户失败");
      setNotice(`${assigningCustomer.name} 已分配成功。`);
      setAssigningCustomer(null);
      await load();
      window.dispatchEvent(new Event("crm-customers-updated"));
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : "分配客户失败");
    } finally {
      setBusy(false);
      setSelected([]);
    }
  }

  async function batchOne(customer: Customer, action: "openSea" | "reassign" | "important" | "cancelImportant", options: { nextFollowAt?: string; reason?: string } = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/customers/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [customer.id], action, nextFollowAt: options.nextFollowAt, reason: options.reason }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "操作失败");
      const actionLabel = action === "openSea" ? "已转入公海" : action === "reassign" ? "已转入再分配池" : action === "important" ? "已标记为重要客户" : "已取消重要标记";
      setNotice(`${customer.name} ${actionLabel}。`);
      await load();
      window.dispatchEvent(new Event("crm-customers-updated"));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  async function toggleImportant(customer: Customer) {
    if (customer.pool === "important") {
      await batchOne(customer, "cancelImportant");
      return;
    }
    const nextFollowAt = window.prompt("重要客户必须设置下次跟进时间，例如：2026-06-20 10:00")?.trim();
    if (!nextFollowAt) return;
    await batchOne(customer, "important", { nextFollowAt });
  }

  async function moveToOpenSea(customer: Customer) {
    if (!window.confirm(`确认将“${customer.name}”转入公海？原负责人将失去编辑权限。`)) return;
    await batchOne(customer, "openSea");
  }

  async function moveToReassign(customer: Customer) {
    const reason = window.prompt("请输入转入再分配池原因", "主管回收")?.trim();
    if (!reason) return;
    await batchOne(customer, "reassign", { reason });
  }

  async function moveToApplication(customer: Customer) {
    if (customer.stage === "银行进件") {
      setNotice(`${customer.name} 已处于银行进件阶段。`);
      return;
    }
    if (!window.confirm(`确认将“${customer.name}”推进到银行进件阶段？`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage: "银行进件" }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "推进银行进件失败");
      void fetch("/api/operation-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerId: customer.id, customerName: customer.name, action: "推进银行进件", reason: "客户列表快捷操作" }),
      }).catch(() => undefined);
      setNotice(`${customer.name} 已推进到银行进件。`);
      await load();
      window.dispatchEvent(new Event("crm-customers-updated"));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "推进银行进件失败");
    } finally {
      setBusy(false);
    }
  }

  async function deleteOne(customer: Customer) {
    if (!window.confirm(`确认删除客户“${customer.name}”？该操作不可恢复。`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/customers/${customer.id}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(result.message || "删除客户失败");
      setNotice(`${customer.name} 已删除。`);
      await load();
      window.dispatchEvent(new Event("crm-customers-updated"));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "删除客户失败");
    } finally {
      setBusy(false);
    }
  }

  async function exportRows() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/customers/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: selected, query }),
      });
      if (!response.ok) {
        const result = await response.json() as { message?: string };
        throw new Error(result.message || "导出失败");
      }
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "导出失败");
    } finally {
      setBusy(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const canAssign = Boolean(user?.permissions.includes("customer.assign"));
  const canEdit = Boolean(user?.permissions.includes("customer.edit"));
  const canDelete = Boolean(user?.permissions.includes("customer.delete"));
  const overdueCount = rows.filter((customer) => customer.days >= 3).length;
  const importantCount = rows.filter((customer) => customer.pool === "important" || customer.level === "A").length;
  const applicationCount = rows.filter((customer) => ["银行进件", "审批中", "已批复", "放款成功", "贷后维护"].includes(customer.stage)).length;
  const amountTotal = rows.reduce((sum, item) => sum + Number(item.value.replace(/[^\d]/g, "")), 0);
  const displayedRows = onlyUnfollowed ? rows.filter((customer) => customer.isUnfollowedByCurrentOwner) : rows;
  return <section className="panel enhanced-customer-list dense-customer-list">
    <div className="panel-head dense-list-head"><div><h3>{listTitles[view]}</h3><p>搜索客户、批量处理、快速进入跟进</p></div><span className="result-count">{onlyUnfollowed ? `当前页 ${displayedRows.length} 位未跟进客户` : `共 ${total} 位客户`}</span></div>
    {notice && <div className="success-notice enhanced-notice">{notice}<button onClick={()=>setNotice("")}>关闭</button></div>}
    {error && <div className="login-error enhanced-notice">{error}</div>}
    <div className="customer-list-brief">
      <span>当前页 <strong>{rows.length}</strong> 位</span>
      <span>重要客户 <strong>{importantCount}</strong> 位</span>
      <span>3天未跟进 <strong>{overdueCount}</strong> 位</span>
      <span>进件/审批 <strong>{applicationCount}</strong> 位</span>
      <span>申请金额：<strong>¥ {(amountTotal / 10000).toFixed(0)}万</strong></span>
    </div>
    <div className="customer-search-shell-v2" style={searchShellStyle}>
      <div className="customer-search-field-v2" style={searchFieldStyle}><Icon name="search" size={16}/><input style={searchInputStyle} aria-label="搜索客户" value={searchKeyword} onChange={(event)=>setSearchKeyword(event.target.value)} onKeyDown={(event)=>{if(event.key==="Enter") applyFilters()}} placeholder="搜索客户姓名、手机号或编号…" /></div>
      <button style={onlyUnfollowed ? {...searchButtonStyle,borderColor:"#fecaca",background:"#fff7f7",color:"#dc2626"} : searchButtonStyle} type="button" onClick={()=>setOnlyUnfollowed((current)=>!current)}><span style={{width:6,height:6,borderRadius:"50%",background:"#ef4444"}}/>仅看未跟进</button>
      <button style={searchButtonStyle} type="button" onClick={()=>setAdvancedOpen((current)=>!current)}><Icon name="grid" size={15}/>{advancedOpen ? "收起筛选" : "高级筛选"}</button>
    </div>
    {advancedOpen && <div className="advanced-filter-grid customer-advanced-filters">
      <label>负责人<select value={draft.owner} onChange={(event)=>setDraft({...draft,owner:event.target.value})}><option value="">全部负责人</option>{assignees.map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username}</option>)}</select></label>
      <label>状态<select value={draft.stage} onChange={(event)=>setDraft({...draft,stage:event.target.value})}><option value="">全部状态</option>{lifecycleStages.map((stage)=><option key={stage}>{stage}</option>)}</select></label>
      <label>来源渠道<input value={draft.source} onChange={(event)=>setDraft({...draft,source:event.target.value})} placeholder="例如：转介绍、导入"/></label>
      <label>是否重要<select value={draft.businessView} onChange={(event)=>setDraft({...draft,businessView:event.target.value})}><option value="">全部客户</option><option value="important">仅重要客户</option></select></label>
      <label>是否未跟进<select value={onlyUnfollowed ? "yes" : ""} onChange={(event)=>setOnlyUnfollowed(event.target.value==="yes")}><option value="">全部客户</option><option value="yes">仅接手后未跟进</option></select></label>
      <label>创建时间从<input type="date" value={draft.createdFrom} onChange={(event)=>setDraft({...draft,createdFrom:event.target.value})}/></label>
      <label>创建时间至<input type="date" value={draft.createdTo} onChange={(event)=>setDraft({...draft,createdTo:event.target.value})}/></label>
      <label>最近跟进从<input type="date" value={draft.lastFollowFrom} onChange={(event)=>setDraft({...draft,lastFollowFrom:event.target.value})}/></label>
      <label>最近跟进至<input type="date" value={draft.lastFollowTo} onChange={(event)=>setDraft({...draft,lastFollowTo:event.target.value})}/></label>
      <label>最低金额<input type="number" min="0" value={draft.minAmount} onChange={(event)=>setDraft({...draft,minAmount:event.target.value})}/></label>
      <label>最高金额<input type="number" min="0" value={draft.maxAmount} onChange={(event)=>setDraft({...draft,maxAmount:event.target.value})}/></label>
    </div>}
    <div className="enhanced-controls">
      <div>{advancedOpen&&<button className="primary" onClick={applyFilters}>应用筛选</button>}<button onClick={resetFilters}>重置</button></div>
      <div><label>排序<select value={sort} onChange={(event)=>{setSort(event.target.value);setPage(1)}}><option value="created_at">创建时间</option><option value="last_follow_at">最近跟进时间</option><option value="days">未跟进天数</option><option value="requested_amount">金额</option></select></label><select value={direction} onChange={(event)=>setDirection(event.target.value)}><option value="desc">降序</option><option value="asc">升序</option></select></div>
    </div>
    <div className="batch-toolbar">
      <strong>已选择 {selected.length} 位客户</strong>
      {canAssign && <button disabled={!selected.length||busy} onClick={()=>setAssignModalOpen(true)}>批量分配负责人</button>}
      {canEdit && <><button disabled={!selected.length||busy} onClick={()=>void batch("openSea")}>批量转入公海</button><button disabled={!selected.length||busy} onClick={()=>void batch("important")}>批量标记重要客户</button><button disabled={!selected.length||busy} onClick={()=>void batch("cancelImportant")}>批量取消重要客户</button></>}
      {canDelete && <button className="danger" disabled={!selected.length||busy} onClick={()=>void batch("delete")}>批量删除</button>}
      <button disabled={busy} onClick={()=>void exportRows()}>批量导出</button>
    </div>
    {loading ? <div className="empty-state compact-empty"><strong>正在读取客户列表...</strong></div> : <CustomerTable rows={displayedRows}
      onView={(customer)=>router.push(`/customers/${customer.id}`)}
      showCallAction
      onApplication={canEdit ? (customer)=>void moveToApplication(customer) : undefined}
      onImportant={canEdit ? (customer)=>void toggleImportant(customer) : undefined}
      onAbandon={canEdit ? (customer)=>void moveToOpenSea(customer) : undefined}
      onReassign={canAssign ? (customer)=>void moveToReassign(customer) : undefined}
      onAssign={canAssign && ["reassign", "teamReassign", "publicPool"].includes(view) ? (customer)=>{setAssigningCustomer(customer);setBatchReason("分配客户")} : undefined}
      onDelete={canDelete ? (customer)=>void deleteOne(customer) : undefined}
      selectedIds={selected}
      onSelectionChange={setSelected}
    />}
    <div className="pagination-bar"><span>第 {page} / {pageCount} 页</span><button disabled={page<=1} onClick={()=>setPage(page-1)}>上一页</button><button disabled={page>=pageCount} onClick={()=>setPage(page+1)}>下一页</button><label>每页<select value={pageSize} onChange={(event)=>{setPageSize(Number(event.target.value));setPage(1)}}>{[10,20,50,100].map((size)=><option key={size}>{size}</option>)}</select> 条</label></div>
    {assignModalOpen&&<div className="modal-backdrop" onClick={()=>setAssignModalOpen(false)}><div className="modal flow-modal" onClick={(event)=>event.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">批量分配</span><h2>选择分配员工</h2></div><button type="button" onClick={()=>setAssignModalOpen(false)}>关闭</button></div><label>已选择客户<input value={`${selected.length} 位客户`} readOnly /></label><label>选择员工<select required value={batchOwner} onChange={(event)=>setBatchOwner(event.target.value)}>{assignees.map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username} · {person.teamName}</option>)}</select></label><label>分配原因<input value={batchReason} onChange={(event)=>setBatchReason(event.target.value)} placeholder="例如：主管批量分配、换人跟进"/></label><div className="modal-actions"><button type="button" onClick={()=>setAssignModalOpen(false)}>取消</button><button className="primary" type="button" disabled={!selected.length||busy||!batchOwner} onClick={()=>void confirmBatchAssign()}>{busy?"分配中...":"确认分配"}</button></div></div></div>}
    {assigningCustomer&&<div className="modal-backdrop" onClick={()=>setAssigningCustomer(null)}><div className="modal flow-modal" onClick={(event)=>event.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">客户分配</span><h2>选择分配员工</h2></div><button type="button" onClick={()=>setAssigningCustomer(null)}>关闭</button></div><label>当前客户<input value={`${assigningCustomer.name} · ${assigningCustomer.phone}`} readOnly /></label><label>选择员工<select required value={batchOwner} onChange={(event)=>setBatchOwner(event.target.value)}>{assignees.map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username} · {person.teamName}</option>)}</select></label><label>分配原因<input value={batchReason} onChange={(event)=>setBatchReason(event.target.value)} placeholder="例如：主管分配客户、换人跟进"/></label><div className="modal-actions"><button type="button" onClick={()=>setAssigningCustomer(null)}>取消</button><button className="primary" type="button" disabled={busy||!batchOwner} onClick={()=>void confirmSingleAssign()}>{busy?"分配中...":"确认分配"}</button></div></div></div>}
  </section>;
}
