"use client";

import Link from "next/link";
import { Icon, IconName } from "@/components/icon";
import { roleLabels, useAuth } from "@/lib/auth";
import { lifecycleStages } from "@/lib/crm-data";
import { useCrmLogs } from "@/lib/crm-logs";
import { useCustomers } from "@/lib/customer-storage";

const poolCards: [string, "mine" | "important" | "openSea" | "publicPool", string, string, IconName][] = [
  ["我的客户", "mine", "销售个人负责并持续跟进", "/my-customers", "users"],
  ["重要客户", "important", "重点推进并开启漏跟提醒", "/important-customers", "bell"],
  ["公海客户", "openSea", "所有销售可查看并领取", "/open-sea-customers", "chart"],
  ["公共池客户", "publicPool", "公司统一管理和分配", "/public-pool", "grid"],
];

export default function DemoPage() {
  const { user } = useAuth();
  const { allCustomers } = useCustomers();
  const logs = useCrmLogs();

  return <>
    <section className="demo-hero"><div><span className="eyebrow">SYSTEM DEMO</span><h2>盈川信贷 CRM 功能演示</h2><p>当前以 <strong>{user ? roleLabels[user.role] : "访客"}</strong> 权限查看，页面数据实时读取自 LocalStorage。</p></div><Link className="primary" href="/dashboard"><Icon name="grid" size={16}/>进入老板看板</Link></section>

    <div className="demo-summary">{[["客户总数",allCustomers.length,"users"],["业务阶段",lifecycleStages.length,"chart"],["客户归属",poolCards.length,"grid"],["操作日志",logs.length,"note"]].map(([label,value,icon])=><article key={label}><div className="metric-icon"><Icon name={icon as IconName}/></div><span>{label}</span><strong>{value}</strong></article>)}</div>

    <section className="panel demo-section"><div className="panel-head"><div><h3>客户业务阶段</h3><p>详情页可独立修改状态，并自动生成状态流转时间轴</p></div></div><div className="demo-stage-list">{lifecycleStages.map((stage,index)=><article key={stage}><span>{String(index+1).padStart(2,"0")}</span><strong>{stage}</strong><b>{allCustomers.filter((customer)=>customer.stage===stage).length}</b></article>)}</div></section>

    <section className="panel demo-section"><div className="panel-head"><div><h3>客户归属流转</h3><p>支持转移、公海领取、公共池分配并自动记录操作人和时间</p></div></div><div className="demo-pool-grid">{poolCards.map(([label,pool,description,href,icon])=><Link href={href} key={pool}><div className="metric-icon"><Icon name={icon}/></div><div><strong>{label}</strong><p>{description}</p></div><b>{allCustomers.filter((customer)=>customer.pool===pool).length}</b><Icon name="chevron" size={14}/></Link>)}</div></section>

    <div className="demo-grid">
      <section className="panel demo-section"><div className="panel-head"><div><h3>角色权限演示</h3><p>不同角色显示不同菜单和操作权限</p></div></div><div className="demo-role-list">{[["销售","仅查看和维护自己的客户，可领取公海客户"],["主管","查看团队客户，可转移和分配客户"],["管理员","查看全部客户，拥有系统管理权限"],["老板","查看全部经营数据和最高管理权限"]].map(([role,detail],index)=><article key={role}><div className={`mini-avatar color-${index}`}>{role[0]}</div><div><strong>{role}</strong><p>{detail}</p></div></article>)}</div></section>
      <section className="panel demo-section"><div className="panel-head"><div><h3>最近客户日志</h3><p>资料、跟进、状态和归属操作统一记录</p></div><Link className="link-button" href={allCustomers[0]?`/customers/${allCustomers[0].id}`:"/my-customers"}>查看客户日志</Link></div><div className="demo-log-list">{logs.slice(0,6).map((log)=><article key={log.id}><div><strong>{log.action}</strong><time>{log.time}</time></div><p>{log.customerName} · {log.operator} · {log.reason || "业务操作"}</p></article>)}</div>{!logs.length&&<div className="empty-state compact-empty"><strong>操作后将在这里显示日志</strong></div>}</section>
    </div>

    <section className="panel demo-entry"><div><h3>推荐演示路径</h3><p>进入客户详情，修改业务阶段或客户归属，即可查看自动生成的状态时间轴和客户日志。</p></div><Link href={allCustomers[0]?`/customers/${allCustomers[0].id}`:"/my-customers"}>打开客户详情 <Icon name="chevron" size={14}/></Link></section>
  </>;
}
