"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";
import { CustomerAssignee, fetchCustomerAssignees } from "@/lib/supabase/crm-repository";

type AssignmentRule = {
  id: string; name: string; team_name: string | null; source: string | null;
  strategy: "round_robin" | "least_customers"; assignee_usernames: string[];
  daily_limit: number; priority: number; is_active: boolean; created_by: string; updated_at: string;
};
type AssignmentLog = { id: string; customer_name: string; assigned_to: string; reason: string | null; created_at: string };
type ChannelSource = { id: string; name: string; is_active: boolean };
type RuleDraft = {
  name: string; teamName: string; source: string; strategy: "round_robin" | "least_customers";
  assigneeUsernames: string[]; dailyLimit: number; priority: number; isActive: boolean;
};

const emptyDraft: RuleDraft = {
  name: "新客户自动分配", teamName: "", source: "", strategy: "round_robin",
  assigneeUsernames: [], dailyLimit: 0, priority: 100, isActive: true,
};

function message(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请稍后重试";
}

export default function AssignmentSettingsPage() {
  const { user } = useAuth();
  const [rules, setRules] = useState<AssignmentRule[]>([]);
  const [logs, setLogs] = useState<AssignmentLog[]>([]);
  const [assignees, setAssignees] = useState<CustomerAssignee[]>([]);
  const [sources, setSources] = useState<ChannelSource[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [editing, setEditing] = useState<AssignmentRule | "new" | null>(null);
  const [draft, setDraft] = useState<RuleDraft>(emptyDraft);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [ruleResponse, people, sourceResponse] = await Promise.all([
      fetch("/api/assignment-rules", { cache: "no-store" }),
      fetchCustomerAssignees(),
      fetch("/api/channel-sources?active=1", { cache: "no-store" }),
    ]);
    const result = await ruleResponse.json() as { rules?: AssignmentRule[]; logs?: AssignmentLog[]; tableReady?: boolean; message?: string };
    const sourceResult = await sourceResponse.json().catch(() => ({})) as { channels?: ChannelSource[] };
    if (!ruleResponse.ok) throw new Error(result.message || "读取自动分配规则失败");
    setRules(result.rules || []);
    setLogs(result.logs || []);
    setTableReady(result.tableReady !== false);
    setAssignees(people);
    if (sourceResponse.ok) setSources(sourceResult.channels || []);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh().catch((loadError) => setError(message(loadError)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function openRule(rule?: AssignmentRule) {
    setEditing(rule || "new");
    setDraft(rule ? {
      name: rule.name,
      teamName: rule.team_name || "",
      source: rule.source || "",
      strategy: rule.strategy,
      assigneeUsernames: rule.assignee_usernames,
      dailyLimit: rule.daily_limit,
      priority: rule.priority,
      isActive: rule.is_active,
    } : { ...emptyDraft, teamName: user?.roleId === "manager" ? user.teamName : "" });
    setError("");
  }

  async function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const url = editing === "new" ? "/api/assignment-rules" : `/api/assignment-rules/${editing?.id}`;
      const response = await fetch(url, {
        method: editing === "new" ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "保存规则失败");
      await refresh();
      setEditing(null);
      setNotice("自动分配规则已保存。");
    } catch (saveError) {
      setError(message(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleRule(rule: AssignmentRule) {
    try {
      const response = await fetch(`/api/assignment-rules/${rule.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: !rule.is_active }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "更新状态失败");
      await refresh();
      setNotice(`${rule.name}已${rule.is_active ? "关闭" : "开启"}。`);
    } catch (toggleError) {
      setError(message(toggleError));
    }
  }

  async function removeRule(rule: AssignmentRule) {
    if (!window.confirm(`确认删除自动分配规则“${rule.name}”？`)) return;
    try {
      const response = await fetch(`/api/assignment-rules/${rule.id}`, { method: "DELETE" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "删除规则失败");
      await refresh();
      setNotice("规则已删除。");
    } catch (deleteError) {
      setError(message(deleteError));
    }
  }

  function toggleAssignee(username: string) {
    setDraft((current) => ({
      ...current,
      assigneeUsernames: current.assigneeUsernames.includes(username)
        ? current.assigneeUsernames.filter((item) => item !== username)
        : [...current.assigneeUsernames, username],
    }));
  }

  return <>
    <div className="page-heading"><div><span className="eyebrow">系统设置</span><h2>新客户分配设置</h2><p>未手动指定负责人的新客户，按照启用规则自动分配给销售。</p></div><button className="primary" disabled={!tableReady} onClick={()=>openRule()}><Icon name="plus" size={15}/>新增分配规则</button></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    {!tableReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>自动分配数据表尚未创建</strong><p>请先执行 supabase/automatic-customer-assignment.sql，执行后刷新本页面。</p></div></div>}

    <div className="settings-tabs"><Link className="active" href="/assignment-settings">新客户分配设置</Link><Link href="/customer-flow-settings">客户流转设置</Link><Link href="/reminder-settings">提醒设置</Link><Link href="/channel-sources">渠道来源管理</Link></div>
    <section className="panel assignment-settings-panel">
      <div className="assignment-setting-head"><span>设置项</span><span>开启状态</span><span>设置说明</span><span>操作</span></div>
      {rules.map((rule)=><article className="assignment-setting-row" key={rule.id}>
        <div><strong>{rule.name}</strong><small>优先级：{rule.priority}</small></div>
        <button className={`crm-switch ${rule.is_active?"on":""}`} onClick={()=>void toggleRule(rule)}><i/>{rule.is_active?"开启":"关闭"}</button>
        <div className="assignment-rule-summary"><p>适用团队：{rule.team_name||"全部团队"} · 客户来源：{rule.source||"全部来源"}</p><p>策略：{rule.strategy==="round_robin"?"顺序轮询":"最少客户优先"} · 每人每日上限：{rule.daily_limit||"不限"}</p><div>{rule.assignee_usernames.map((username)=><em key={username}>{assignees.find((person)=>person.username===username)?.displayName||username}</em>)}</div></div>
        <div className="assignment-row-actions"><button onClick={()=>openRule(rule)}>编辑</button><button className="danger" onClick={()=>void removeRule(rule)}>删除</button></div>
      </article>)}
      {!rules.length&&<div className="empty-state compact-empty"><strong>{tableReady?"暂无自动分配规则":"执行迁移后可创建规则"}</strong><p>没有启用规则时，新客户仍进入原有待分配池。</p></div>}
    </section>

    <section className="panel assignment-log-panel"><div className="panel-head"><div><h3>最近自动分配记录</h3><p>记录系统把客户分配给哪位销售以及使用的规则。</p></div><span className="result-count">{logs.length} 条</span></div><div className="table-wrap"><table><thead><tr><th>客户</th><th>分配负责人</th><th>分配原因</th><th>分配时间</th></tr></thead><tbody>{logs.map((log)=><tr key={log.id}><td><strong>{log.customer_name}</strong></td><td>{assignees.find((person)=>person.username===log.assigned_to)?.displayName||log.assigned_to}</td><td>{log.reason||"自动分配"}</td><td>{new Date(log.created_at).toLocaleString("zh-CN",{hour12:false})}</td></tr>)}</tbody></table></div>{!logs.length&&<div className="empty-state compact-empty"><strong>暂无自动分配记录</strong></div>}</section>

    {editing&&<div className="modal-backdrop"><form className="modal assignment-rule-modal" onSubmit={saveRule}><div className="modal-head"><div><span className="eyebrow">新客户分配</span><h2>{editing==="new"?"新增分配规则":"编辑分配规则"}</h2></div><button type="button" onClick={()=>setEditing(null)}><Icon name="close" size={16}/></button></div>
      <div className="assignment-rule-form"><label>规则名称<input required value={draft.name} onChange={(event)=>setDraft({...draft,name:event.target.value})}/></label><label>适用团队<input value={user?.roleId==="manager"?user.teamName:draft.teamName} disabled={user?.roleId==="manager"} placeholder="留空表示全部团队" onChange={(event)=>setDraft({...draft,teamName:event.target.value})}/></label><label>客户来源<select value={draft.source} onChange={(event)=>setDraft({...draft,source:event.target.value})}><option value="">全部来源</option>{draft.source&&!sources.some((source)=>source.name===draft.source)&&<option value={draft.source}>{draft.source}</option>}{sources.map((source)=><option key={source.id} value={source.name}>{source.name}</option>)}</select></label><label>分配策略<select value={draft.strategy} onChange={(event)=>setDraft({...draft,strategy:event.target.value as RuleDraft["strategy"]})}><option value="round_robin">顺序轮询</option><option value="least_customers">最少客户优先</option></select></label><label>每人每日上限<input type="number" min="0" value={draft.dailyLimit} onChange={(event)=>setDraft({...draft,dailyLimit:Number(event.target.value)})}/><small>0 表示不限</small></label><label>优先级<input type="number" value={draft.priority} onChange={(event)=>setDraft({...draft,priority:Number(event.target.value)})}/><small>数字越大越优先匹配</small></label></div>
      <div className="assignment-assignees"><strong>参与分配销售</strong><p>主管只能选择本人和直属下属；停用账号不会参与分配。</p><div>{assignees.map((person)=><label key={person.id}><input type="checkbox" checked={draft.assigneeUsernames.includes(person.username)} onChange={()=>toggleAssignee(person.username)}/><span><b>{person.displayName}</b><small>{person.username} · {person.teamName}</small></span></label>)}</div></div>
      {error&&<div className="login-error">{error}</div>}<div className="modal-actions"><button type="button" onClick={()=>setEditing(null)}>取消</button><button className="primary" disabled={busy} type="submit">{busy?"保存中...":"保存规则"}</button></div>
    </form></div>}
  </>;
}
