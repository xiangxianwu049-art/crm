"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { EnhancedCustomerList, type EnhancedCustomerListView } from "./enhanced-customer-list";
import { Icon } from "./icon";
import type { Customer } from "@/lib/crm-data";
import { useAuth } from "@/lib/auth";
import { buildAiTodos } from "@/lib/ai-sales-assistant";

type View = Exclude<EnhancedCustomerListView, "manage">;
type ReminderSummary = { followupCount: number; leakCount: number };

export function CustomerWorkspacePage({ view }: { view: View }) {
  const { user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Customer[]>([]);
  const [riskSummary, setRiskSummary] = useState<ReminderSummary | null>(null);

  useEffect(() => {
    if (!user?.permissions.includes("followup.view")) return;
    let active = true;
    void fetch("/api/reminder-summary", { cache: "no-store" }).then(async (response) => {
      const summary = await response.json() as ReminderSummary;
      if (active && response.ok) setRiskSummary(summary);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user?.permissions]);

  const updateRows = useCallback((nextRows: Customer[]) => {
    setRows(nextRows);
  }, []);

  const followupRiskCount = riskSummary?.followupCount ?? 0;
  const leakRiskCount = riskSummary?.leakCount ?? 0;
  const reminderCount = followupRiskCount + leakRiskCount;
  const riskLoaded = Boolean(riskSummary);
  const aiTodos = useMemo(() => view === "mine" ? buildAiTodos(rows).slice(0, 7) : [], [rows, view]);
  const amountTotal = rows.reduce((sum, item) => sum + Number(item.value.replace(/[^\d]/g, "")), 0);

  return <>
    {view==="mine"&&<section className="panel ai-todo-center"><div className="panel-head"><div><h3>AI 待办中心</h3><p>根据客户跟进、风险和成交可能性自动排序</p></div><span className="period-label">{aiTodos.length} 项待办</span></div><div className="ai-todo-list">{aiTodos.map((todo,index)=><button key={`${todo.customer.id}-${todo.label}`} onClick={()=>router.push(`/customers/${todo.customer.id}`)}><b>{index+1}</b><div className={`mini-avatar color-${index%4}`}>{todo.customer.name[0]}</div><div><strong>{todo.label} · {todo.customer.name}</strong><p>{todo.reason} · {todo.customer.stage}</p></div><span>{todo.priority>=90?"立即处理":todo.priority>=75?"优先处理":"今日处理"}</span><Icon name="chevron" size={13}/></button>)}</div>{!aiTodos.length&&<div className="empty-state compact-empty"><strong>暂无 AI 待办</strong></div>}</section>}
    {(view === "mine" || view === "important") && reminderCount > 0 && <div className={view==="important"?"attention-banner red-attention":"attention-banner yellow-attention"}><Icon name="bell" size={16}/><div><strong>{view==="important"?"重要客户红色漏跟提醒":"我的客户漏跟提醒"}</strong><p>{reminderCount} 位客户进入统一提醒口径，请优先处理计划跟进或新数据漏跟问题。</p></div></div>}
    <div className="metrics compact-metrics">{[["当前客户",String(rows.length)],["跟进提醒",riskLoaded?String(followupRiskCount):"读取中"],["新数据漏跟",riskLoaded?String(leakRiskCount):"读取中"],["预计金额",`¥ ${(amountTotal/10000).toFixed(0)}万`]].map(([label,value],index)=><article className="metric-card" key={label}><div className={`metric-icon metric-${index}`}><Icon name={index===3?"chart":"users"}/></div><p>{label}</p><h3>{value}</h3></article>)}</div>
    <EnhancedCustomerList view={view} onRowsChange={updateRows}/>
  </>;
}
