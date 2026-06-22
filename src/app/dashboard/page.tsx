"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, IconName } from "@/components/icon";
import { lifecycleStages } from "@/lib/crm-data";
import { useCustomers } from "@/lib/customer-storage";

const salesTarget: Record<string, number> = { "周明": 8, "张琪": 7, "李哲": 6 };
type DashboardRiskSummary = {
  total: number;
  followupCount: number;
  leakCount: number;
  inactiveThreeDays: number;
  leakDayOne: number;
  leakDayTwoThree: number;
  leakDayFour: number;
  highRiskCustomers: Array<{ customerId: string; customerName: string; owner: string; stage: string; reason: string; href: string }>;
};

export default function DashboardPage() {
  const { customers } = useCustomers();
  const [riskSummary, setRiskSummary] = useState<DashboardRiskSummary | null>(null);
  const important = customers.filter((item) => item.pool === "important").length;
  const openSea = customers.filter((item) => item.pool === "openSea").length;
  const expectedFunding = customers.filter((item) => ["银行进件", "审批中", "放款成功"].includes(item.stage)).reduce((sum, item) => sum + Number(item.value.replace(/[^\d]/g, "")), 0);
  const maxStageCount = Math.max(...lifecycleStages.map((stage) => customers.filter((item) => item.stage === stage).length), 1);
  const sales = Object.keys(salesTarget).map((owner) => {
    const owned = customers.filter((item) => item.owner === owner);
    const funded = owned.filter((item) => item.stage === "放款成功");
    const advanced = owned.filter((item) => lifecycleStages.indexOf(item.stage as typeof lifecycleStages[number]) >= 4).length;
    return { owner, total: owned.length, advanced, amount: funded.reduce((sum, item) => sum + Number(item.value.replace(/[^\d]/g, "")), 0), follows: owned.reduce((sum, item) => sum + Math.max(1, 8 - item.days), 0), conversion: owned.length ? Math.round(advanced / owned.length * 100) : 0 };
  }).sort((a, b) => b.amount - a.amount || b.advanced - a.advanced);

  useEffect(() => {
    let active = true;
    void fetch("/api/reminder-summary", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as DashboardRiskSummary;
        if (response.ok && active) setRiskSummary(result);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const metrics: [string, string, string, IconName][] = [
    ["总客户数", String(customers.length), "全部客户资源", "users"],
    ["本月新增客户", String(customers.filter((item) => item.createdAt?.startsWith("2026-06") || item.stage === "新线索").length), "2026年6月", "note"],
    ["重要客户数", String(important), "重点跟进客户", "bell"],
    ["公海客户数", String(openSea), "可供销售领取", "clock"],
    ["预计放款金额", `¥ ${(expectedFunding / 10000).toFixed(0)}万`, "进件、审批及放款", "chart"],
  ];

  return <>
    <div className="dashboard-heading"><div><span className="eyebrow">经营管理驾驶舱</span><h2>信贷销售业务概览</h2><p>聚焦客户转化、团队业绩与业务风险，数据实时读取自客户销售阶段。</p></div><div className="dashboard-date"><Icon name="clock" size={15}/><span>数据更新于今天</span><strong>{customers.length} 位客户</strong></div></div>
    <div className="management-metrics">{metrics.map(([label,value,detail,icon],index)=><article className="management-metric" key={label}><div className={`metric-icon metric-${index%4}`}><Icon name={icon}/></div><div><p>{label}</p><h3>{value}</h3><small>{detail}</small></div>{index===3&&openSea>0?<span className="risk-dot"/>:null}</article>)}</div>

    <section className="panel compact-funnel-panel">
      <div className="panel-head"><div><h3>信贷销售漏斗</h3><p>从新线索到贷后维护的阶段人数分布</p></div><Link className="link-button" href="/my-customers">查看我的客户 <Icon name="chevron" size={14}/></Link></div>
      <div className="horizontal-funnel">{lifecycleStages.map((stage,index)=>{const count=customers.filter((item)=>item.stage===stage).length;return <div className="funnel-stage" key={stage}><div className="funnel-stage-top"><span>{String(index+1).padStart(2,"0")}</span><strong>{count}</strong></div><div className="funnel-shape" style={{opacity:.45+(count/maxStageCount)*.55}}/><p>{stage}</p>{index<lifecycleStages.length-1&&<Icon name="chevron" size={12}/>}</div>})}</div>
    </section>

    <div className="risk-statistics">
      {[
        ["长期未跟进客户",riskSummary?.inactiveThreeDays ?? 0,"按提醒设置的长期未跟进口径统计"],
        ["新数据漏跟客户",riskSummary?.leakCount ?? 0,"首日8遍、二/三天早晚跟进口径"],
        ["建议换人客户",riskSummary?.leakDayFour ?? 0,"第4天仍未有效跟出，建议主管介入"],
      ].map(([label,value,detail],index)=><article className={`risk-stat risk-${index}`} key={label}><div className="risk-stat-icon"><Icon name={index===2?"clock":"bell"} size={20}/></div><div className="risk-stat-content"><span>{label}</span><p>{detail}</p></div><strong>{value}<small>位</small></strong></article>)}
    </div>

    <div className="management-grid">
      <section className="panel ranking-panel"><div className="panel-head"><div><h3>销售排行榜</h3><p>按成交金额、跟进次数及转化率评估</p></div><span className="period-label">本月</span></div><div className="ranking-head"><span>排名 / 销售</span><span>客户数</span><span>成交金额</span><span>跟进次数</span><span>转化率</span></div>{sales.map((person,index)=><div className="ranking-row" key={person.owner}><div><b className={`rank rank-${index+1}`}>{index+1}</b><div className={`mini-avatar color-${index}`}>{person.owner[0]}</div><strong>{person.owner}</strong></div><span>{person.total}</span><span>¥{(person.amount/10000).toFixed(0)}万</span><span>{person.follows}</span><div className="rank-progress"><div><i style={{width:`${person.conversion}%`}}/></div><small>{person.conversion}%</small></div></div>)}</section>
      <section className="panel reminders"><div className="panel-head"><div><h3>高风险客户</h3><p>统一读取计划跟进提醒与新数据漏跟执行提醒</p></div><Link className="link-button" href="/reminders">查看全部提醒 <Icon name="chevron" size={14}/></Link></div><div className="reminder-list">{(riskSummary?.highRiskCustomers || []).slice(0,5).map((item,index)=><Link className="reminder" href={item.href} key={item.customerId}><div className={`mini-avatar color-${index%4}`}>{item.customerName[0]}</div><div><strong>{item.customerName}</strong><p>{item.stage} · {item.owner}</p></div><time className="overdue">{item.reason}</time></Link>)}</div>{riskSummary&&!riskSummary.highRiskCustomers.length&&<div className="empty-state compact-empty"><strong>暂无高风险客户</strong></div>}</section>
    </div>

    <section className="panel funding-panel"><div className="panel-head"><div><h3>放款进度监控</h3><p>重点关注银行进件至放款成功阶段</p></div></div><div className="funding-stages">{["银行进件","审批中","放款成功"].map((stage,index)=>{const items=customers.filter((item)=>item.stage===stage);const amount=items.reduce((sum,item)=>sum+Number(item.value.replace(/[^\d]/g,"")),0);return <article key={stage}><span>{stage}</span><strong>{items.length} <small>位客户</small></strong><p>涉及金额 ¥ {(amount/10000).toFixed(0)}万</p><div><i style={{width:`${Math.max(items.length/maxStageCount*100,5)}%`}}/></div>{index<2&&<Icon name="chevron" size={16}/>}</article>})}</div></section>
  </>;
}
