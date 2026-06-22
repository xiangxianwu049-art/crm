"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";

type Reminder = {
  customerId: string;
  customerName: string;
  owner: string;
  stage: string;
  nextFollowAt: string | null;
  lastFollowAt: string | null;
  lastFollowSummary: string | null;
  overdueDays: number;
};

type ReminderGroups = {
  today: Reminder[];
  overdue: Reminder[];
  inactiveThreeDays: Reminder[];
};
type ReminderSummary = {
  total: number;
  followupCount: number;
  leakCount: number;
  leakDayOne: number;
  leakDayTwoThree: number;
  leakDayFour: number;
  scopeLabel: string;
  generatedAt: string;
};

const emptyGroups: ReminderGroups = { today: [], overdue: [], inactiveThreeDays: [] };

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "待设置";
}

export default function RemindersPage() {
  const router = useRouter();
  const [groups, setGroups] = useState<ReminderGroups>(emptyGroups);
  const [summary, setSummary] = useState<ReminderSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void Promise.all([
      fetch("/api/follow-up-reminders", { cache: "no-store" }),
      fetch("/api/reminder-summary", { cache: "no-store" }),
    ])
      .then(async ([groupsResponse, summaryResponse]) => {
        const groupResult = await groupsResponse.json() as ReminderGroups & { message?: string };
        const summaryResult = await summaryResponse.json() as ReminderSummary & { message?: string };
        if (!groupsResponse.ok) throw new Error(groupResult.message || "读取跟进提醒失败");
        if (!summaryResponse.ok) throw new Error(summaryResult.message || "读取提醒汇总失败");
        setGroups(groupResult);
        setSummary(summaryResult);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "读取跟进提醒失败"))
      .finally(() => setLoading(false));
  }, []);

  const reminders = useMemo(() => {
    const unique = new Map<string, Reminder & { kind: string }>();
    groups.today.forEach((item) => unique.set(item.customerId, { ...item, kind: "今日应跟进" }));
    groups.inactiveThreeDays.forEach((item) => {
      if (!unique.has(item.customerId)) unique.set(item.customerId, { ...item, kind: "3天未跟进" });
    });
    groups.overdue.forEach((item) => unique.set(item.customerId, { ...item, kind: "已超时" }));
    return [...unique.values()].sort((a, b) => b.overdueDays - a.overdueDays);
  }, [groups]);

  return <>
    <div className="page-heading"><div><span className="eyebrow">智能漏跟规则</span><h2>漏跟提醒（{summary?.total ?? reminders.length}）</h2><p>顶部数字统一合并计划跟进提醒与新数据漏跟执行提醒。</p></div><Link className="primary" href="/leak-follow-stats"><Icon name="clock" size={15}/>查看漏跟统计</Link></div>
    {error&&<div className="login-error employee-error">{error}</div>}
    <div className="metrics compact-metrics">{[["全部提醒",summary?.total ?? reminders.length],["计划跟进提醒",summary?.followupCount ?? reminders.length],["新数据漏跟",summary?.leakCount ?? 0],["3天未跟进",groups.inactiveThreeDays.length]].map(([label,value],i)=><article className="metric-card" key={label}><div className={`metric-icon metric-${i}`}><Icon name={i===2?"clock":"bell"}/></div><p>{label}</p><h3>{value}</h3></article>)}</div>
    {summary&&<section className="panel reminder-summary-panel"><div className="panel-head"><div><h3>新数据漏跟执行提醒</h3><p>统计范围：{summary.scopeLabel} · 生成时间：{formatDate(summary.generatedAt)}</p></div><Link className="link-button" href="/leak-follow-stats">查看明细 <Icon name="chevron" size={14}/></Link></div><div className="leak-summary-grid"><article><span>第一天未打满8遍</span><strong className={summary.leakDayOne?"risk-text":""}>{summary.leakDayOne}</strong></article><article><span>第二/三天早晚未完成</span><strong className={summary.leakDayTwoThree?"risk-text":""}>{summary.leakDayTwoThree}</strong></article><article><span>第四天建议换人</span><strong className={summary.leakDayFour?"risk-text":""}>{summary.leakDayFour}</strong></article><article><span>计划跟进提醒</span><strong>{summary.followupCount}</strong></article></div></section>}
    <section className="panel"><div className="panel-head"><div><h3>需要处理的客户</h3><p>优先展示已超过计划跟进时间的客户</p></div></div><div className="alert-list">{reminders.map((item,index)=><article className={item.kind==="已超时"?"alert-item urgent-alert":"alert-item warning-alert"} key={item.customerId}><div className={`mini-avatar color-${index%4}`}>{item.customerName[0]}</div><div><strong>{item.customerName}</strong><p>{item.stage} · 下次跟进：{formatDate(item.nextFollowAt)}</p><small>负责人：{item.owner} · 最近跟进：{formatDate(item.lastFollowAt)}{item.lastFollowSummary?` · ${item.lastFollowSummary}`:""}</small></div><time>{item.kind}{item.overdueDays?` ${item.overdueDays} 天`:""}</time><button onClick={()=>router.push(`/customers/${item.customerId}`)}>立即处理</button></article>)}</div>{!loading&&!reminders.length&&<div className="empty-state"><Icon name="bell" size={28}/><strong>暂无漏跟客户</strong></div>}{loading&&<div className="empty-state"><strong>正在读取跟进提醒...</strong></div>}</section>
  </>;
}
