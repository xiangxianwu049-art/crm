"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";

type LeakCustomer = {
  customerId: string; customerName: string; phone: string; owner: string; teamName: string; leadCreatedAt: string; day: number;
  followCount: number; validAttemptCount: number; remainingAttempts: number; morningDone: boolean; eveningDone: boolean;
  lastFollowAt: string | null; lastFollowContent: string | null; aiSuggestion: string;
};
type Ranking = { owner: string; newLeadCount: number; requiredAttempts: number; actualAttempts: number; leakCustomerCount: number; effectiveCount: number; effectiveRate: number; dayOneCompletionRate: number; dayTwoThreeCompletionRate: number };
type LeakStats = {
  meta: {
    generatedAt: string;
    scopeLabel: string;
    processedCustomers: number;
    limit: number;
    dayOneRequiredAttempts: number;
    morningWindow: string;
    eveningWindow: string;
  };
  summary: { todayNewTotal: number; followedCustomers: number; unfollowedCustomers: number; dayOneRequired: number; dayOneCompleted: number; dayOneIncomplete: number; effectiveCustomers: number; effectiveRate: number };
  dayOneLeaks: LeakCustomer[]; dayTwoThree: LeakCustomer[]; dayFourReassign: LeakCustomer[]; ranking: Ranking[];
};

function formatTime(value: string | null) {
  return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "暂无";
}

export default function LeakFollowStatsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [stats, setStats] = useState<LeakStats | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [pushing, setPushing] = useState(false);

  async function loadStats() {
    setLoading(true);
    try {
      const response = await fetch("/api/leak-follow-stats?limit=200", { cache: "no-store" });
      const result = await response.json() as LeakStats & { message?: string };
      if (!response.ok) throw new Error(result.message || "读取漏跟统计失败");
      setStats(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取漏跟统计失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadStats(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function pushFeishu() {
    setPushing(true);
    setNotice("");
    try {
      const response = await fetch("/api/integrations/feishu/send-leak-follow-report", { method: "POST" });
      const result = await response.json() as { message?: string; ok?: boolean; skipped?: boolean };
      if (!response.ok) throw new Error(result.message || "飞书推送失败");
      setNotice(result.skipped ? "未配置飞书 Webhook，已跳过推送。" : "漏跟统计已推送到飞书群。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "飞书推送失败");
    } finally {
      setPushing(false);
    }
  }

  async function moveToReassign(customer: LeakCustomer) {
    if (!window.confirm(`确认将“${customer.customerName}”转入再分配池？`)) return;
    const response = await fetch(`/api/customers/${customer.customerId}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ pool: "reassign", owner: null, reassign_reason: "新数据连续3天未有效跟出，建议换人跟进" }),
    });
    const result = await response.json() as { message?: string };
    if (!response.ok) return setError(result.message || "转入再分配池失败");
    setNotice(`${customer.customerName} 已转入再分配池。`);
    await loadStats();
  }

  if (loading && !stats) return <div className="empty-state"><strong>正在计算新数据漏跟统计...</strong></div>;
  if (!stats) return <div className="login-error">{error || "暂无统计数据"}</div>;
  const summaryCards = [
    ["今日新数据", stats.summary.todayNewTotal], ["已跟进客户", stats.summary.followedCustomers], ["未跟进客户", stats.summary.unfollowedCustomers],
    ["第一天应打8遍", stats.summary.dayOneRequired], ["已打满8遍", stats.summary.dayOneCompleted], ["未打满8遍", stats.summary.dayOneIncomplete],
    ["有效跟出客户", stats.summary.effectiveCustomers], ["有效跟出率", `${stats.summary.effectiveRate}%`],
  ];
  const canAssign = Boolean(user?.permissions.includes("customer.assign"));

  return <>
    <div className="page-heading"><div><span className="eyebrow">新数据执行管理</span><h2>漏跟统计</h2><p>按第一天8遍、第二/三天早晚跟进和第四天换人规则检查业务员执行情况。</p></div><button className="primary" disabled={pushing} onClick={()=>void pushFeishu()}><Icon name="bell" size={15}/>{pushing?"推送中...":"推送漏跟统计到飞书"}</button></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    <section className="panel leak-summary-panel"><div className="panel-head"><div><h3>今日新数据统计</h3><p>按当前真实日期和登录人权限范围统计，第一天只看有效触达尝试，不把普通备注当作打遍次数。</p></div></div><div className="leak-meta-strip"><span>生成时间：{formatTime(stats.meta.generatedAt)}</span><span>统计范围：{stats.meta.scopeLabel}</span><span>处理客户：{stats.meta.processedCustomers}/{stats.meta.limit}</span><span>规则：首日 {stats.meta.dayOneRequiredAttempts} 遍 · 早 {stats.meta.morningWindow} · 晚 {stats.meta.eveningWindow}</span></div><div className="leak-summary-grid">{summaryCards.map(([label,value],index)=><article key={label}><span>{label}</span><strong className={index===5?"risk-text":""}>{value}</strong></article>)}</div></section>
    <LeakCustomerSection title="第一天漏跟客户" description="未有效跟出、未豁免，且今日有效尝试少于8次。" rows={stats.dayOneLeaks} router={router} mode="dayOne"/>
    <LeakCustomerSection title="第二/三天早晚跟进统计" description="第2或第3天仍未跟出，需要完成早上和晚上各一次。" rows={stats.dayTwoThree} router={router} mode="morningEvening"/>
    <section className="panel leak-section"><div className="panel-head"><div><h3>第四天建议换人客户</h3><p>连续3天仍未有效跟出且没有有效豁免备注。</p></div><span className="period-label">{stats.dayFourReassign.length} 位</span></div><div className="leak-customer-list">{stats.dayFourReassign.map((item)=><article key={item.customerId}><div><strong>{item.customerName} · {item.phone}</strong><p>{item.owner} · 已跟进 {item.followCount} 次 · 最近：{formatTime(item.lastFollowAt)}</p><small>{item.lastFollowContent || "暂无具体跟进内容"}</small><em>{item.aiSuggestion}</em></div><div className="leak-actions">{canAssign&&<button onClick={()=>void moveToReassign(item)}>转入再分配</button>}<button onClick={()=>router.push(`/customers/${item.customerId}`)}>{canAssign?"换负责人 / 详情":"去客户详情"}</button></div></article>)}</div>{!stats.dayFourReassign.length&&<Empty/>}</section>
    <section className="panel leak-ranking"><div className="panel-head"><div><h3>业务员漏跟排行</h3><p>比较新数据执行次数、有效跟出率和规则完成率。</p></div></div><div className="leak-ranking-head"><span>业务员</span><span>新数据</span><span>应跟/实跟</span><span>漏跟客户</span><span>有效跟出</span><span>有效率</span><span>首日完成率</span><span>早晚完成率</span></div>{stats.ranking.map((item)=><div className="leak-ranking-row" key={item.owner}><strong>{item.owner}</strong><span>{item.newLeadCount}</span><span>{item.requiredAttempts}/{item.actualAttempts}</span><span>{item.leakCustomerCount}</span><span>{item.effectiveCount}</span><span>{item.effectiveRate}%</span><span>{item.dayOneCompletionRate}%</span><span>{item.dayTwoThreeCompletionRate}%</span></div>)}</section>
  </>;
}

function LeakCustomerSection({ title, description, rows, router, mode }: { title: string; description: string; rows: LeakCustomer[]; router: ReturnType<typeof useRouter>; mode: "dayOne" | "morningEvening" }) {
  return <section className="panel leak-section"><div className="panel-head"><div><h3>{title}</h3><p>{description}</p></div><span className="period-label">{rows.length} 位</span></div><div className="leak-customer-list">{rows.map((item)=><article key={item.customerId}><div><strong>{item.customerName} · {item.phone}</strong><p>{item.owner} · 第 {item.day} 天 · 创建：{formatTime(item.leadCreatedAt)}</p><small>{mode==="dayOne"?`今日有效尝试 ${item.validAttemptCount} 次，还差 ${item.remainingAttempts} 次`:`早上：${item.morningDone?"已完成":"未完成"} · 晚上：${item.eveningDone?"已完成":"未完成"}`} · 最近：{formatTime(item.lastFollowAt)} · {item.lastFollowContent || "暂无内容"}</small></div><button onClick={()=>router.push(`/customers/${item.customerId}`)}>去跟进</button></article>)}</div>{!rows.length&&<Empty/>}</section>;
}

function Empty() {
  return <div className="empty-state compact-empty"><strong>当前没有符合条件的客户</strong></div>;
}
