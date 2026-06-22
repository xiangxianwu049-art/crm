"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, IconName } from "./icon";
import { roleLabels, useAuth } from "@/lib/auth";
import { requiredPermissionForPath, roleCanAccessPath } from "@/lib/access-control";

type NavItem = { label: string; href: string; icon: IconName; permission: string; roles?: string[] };
const navGroups: { title: string; items: NavItem[] }[] = [
  { title: "工作台", items: [
    { label: "我的客户", href: "/my-customers", icon: "users", permission: "customer.view" },
    { label: "重要客户", href: "/important-customers", icon: "bell", permission: "customer.view" },
    { label: "漏跟统计", href: "/leak-follow-stats", icon: "clock", permission: "followup.view" },
    { label: "再分配客户", href: "/reassign-customers", icon: "grid", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "团队我的客户", href: "/team-customers", icon: "users", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "团队重要客户", href: "/team-important-customers", icon: "bell", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "团队再分配客户", href: "/team-reassign-customers", icon: "grid", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "公海客户", href: "/open-sea-customers", icon: "chart", permission: "customer.view" },
    { label: "公共池客户", href: "/public-pool", icon: "grid", permission: "customer.view", roles: ["manager", "admin", "boss"] },
  ] },
  { title: "业务管理", items: [
    { label: "老板看板", href: "/dashboard", icon: "grid", permission: "sales.report", roles: ["admin", "boss"] },
    { label: "客户管理", href: "/customers/manage", icon: "users", permission: "customer.edit", roles: ["manager", "admin", "boss"] },
    { label: "客户导入", href: "/customers/import", icon: "plus", permission: "customer.import", roles: ["manager", "admin", "boss"] },
    { label: "跟进记录", href: "/follow-ups", icon: "note", permission: "followup.view" },
    { label: "销售分析", href: "/sales-analysis", icon: "chart", permission: "sales.report", roles: ["admin", "boss"] },
    { label: "员工管理", href: "/employees", icon: "users", permission: "employee.manage", roles: ["manager", "admin", "boss"] },
    { label: "自动分配设置", href: "/assignment-settings", icon: "arrow", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "客户流转设置", href: "/customer-flow-settings", icon: "clock", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
    { label: "提醒设置", href: "/reminder-settings", icon: "bell", permission: "followup.view", roles: ["manager", "admin", "boss"] },
    { label: "渠道来源管理", href: "/channel-sources", icon: "grid", permission: "customer.assign", roles: ["manager", "admin", "boss"] },
  ] },
  { title: "系统管理", items: [
    { label: "操作指南", href: "/operation-guide", icon: "note", permission: "customer.view" },
    { label: "产品管理", href: "/products", icon: "note", permission: "product.manage", roles: ["admin", "boss"] },
    { label: "AI知识库", href: "/knowledge", icon: "chart", permission: "permission.manage", roles: ["admin", "boss"] },
    { label: "权限管理", href: "/permissions", icon: "users", permission: "permission.manage", roles: ["admin", "boss"] },
  ] },
];
const nav = navGroups.flatMap((group) => group.items);
const pageDescriptions: Record<string, string> = {
  "/my-customers": "默认归属销售个人；3天未跟进显示黄色提醒。",
  "/important-customers": "手动标记的重要客户；必须设置下次跟进时间，3天未跟进显示红色提醒。",
  "/reassign-customers": "负责人失效、主管回收或待重新分配的客户。",
  "/team-customers": "查看当前团队业务员负责的普通客户，不包含主管本人客户。",
  "/team-important-customers": "查看当前团队业务员负责的重点客户，不包含主管本人客户。",
  "/team-reassign-customers": "查看当前团队范围内等待重新分配的客户。",
  "/open-sea-customers": "7天未跟进、主动放弃或失联30天的客户，所有销售均可领取。",
  "/public-pool": "广告、渠道和待分配线索，由主管或管理员统一分配。",
};

function currentDateLabel() {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" })
    .format(new Date())
    .replace("星期", " · 星期");
}

export function CrmShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, ready, logout } = useAuth();
  const [reminderCount, setReminderCount] = useState(0);
  const [newLeadAlerts, setNewLeadAlerts] = useState<Array<{ id: string; name: string; phone: string; source: string | null; owner: string | null; product: string }>>([]);
  const [showNewLeads, setShowNewLeads] = useState(false);
  const isPublic = pathname === "/login" || pathname === "/403";
  const required = requiredPermissionForPath(pathname);
  const allowed = user ? (!required || user.permissions.includes(required)) && roleCanAccessPath(pathname, user.roleId) : false;
  useEffect(() => {
    if (!ready) return;
    if (!user && !isPublic) router.replace("/login");
    if (user && pathname === "/login") router.replace("/my-customers");
    if (user && !isPublic && !allowed) router.replace("/403");
  }, [allowed, isPublic, pathname, ready, router, user]);

  useEffect(() => {
    if (!user?.permissions.includes("followup.view")) return;
    let alive = true;
    void fetch("/api/reminder-summary", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as {
          total?: number;
          newLeadAlerts?: Array<{ id: string; name: string; phone: string; source: string | null; owner: string | null; product: string }>;
        };
        if (!response.ok) throw new Error("读取提醒数量失败");
        if (!alive) return;
        setReminderCount(Number(result.total || 0));
        setNewLeadAlerts(result.newLeadAlerts || []);
      })
      .catch(() => {
        if (alive) {
          setReminderCount(0);
          setNewLeadAlerts([]);
        }
      });
    return () => { alive = false; };
  }, [user?.permissions]);

  if (isPublic) return <>{children}</>;
  if (!ready || !user || !allowed) return <div className="auth-loading">正在验证访问权限...</div>;
  const current = nav.find((item) => pathname === item.href)?.label ?? (pathname.startsWith("/customers/") ? "客户详情" : "信贷销售 CRM");
  const pageDescription = pageDescriptions[pathname];
  return <div className="app-shell">
    <aside className="sidebar">
      <Link className="brand" href="/my-customers"><div className="brand-mark"><span /></div><div><strong>盈川 CRM</strong><small>信贷销售管理系统</small></div></Link>
      <nav>{navGroups.map((group,index)=>{const items=group.items.filter((item)=>user.permissions.includes(item.permission) && (!item.roles || item.roles.includes(user.roleId)));return items.length?<div key={group.title}><p className={`nav-caption ${index?"second":""}`}>{group.title}</p>{items.map((item)=><NavLink key={item.href} item={item} active={pathname===item.href}/>)}</div>:null})}</nav>
      <button className="sidebar-foot user-button" onClick={()=>{void logout().then(()=>router.replace("/login"))}}><div className="avatar">{user.name[0]}</div><div><strong>{user.name}</strong><small>{roleLabels[user.role]} · 点击退出</small></div><Icon name="chevron" size={16}/></button>
    </aside>
    <main className="main"><header className="topbar"><div><p suppressHydrationWarning>{currentDateLabel()}</p><h1>{current}</h1>{pageDescription&&<small className="topbar-description">{pageDescription}</small>}</div><div className="top-actions">{user.permissions.includes("customer.view")&&<div className="new-lead-alert-wrapper"><button className={`reminder-button new-lead-button ${newLeadAlerts.length?"has-new-leads":""}`} type="button" onClick={()=>setShowNewLeads((value)=>!value)}><Icon name="plus"/><span>新客户</span><b>{newLeadAlerts.length}</b></button>{showNewLeads&&<div className="new-lead-popover"><div className="new-lead-popover-head"><strong>新客户提醒</strong><small>{newLeadAlerts.length ? "优先处理未跟进新线索" : "暂无待处理新线索"}</small></div>{newLeadAlerts.length?<div className="new-lead-list">{newLeadAlerts.map((customer)=><Link href={`/customers/${customer.id}`} key={customer.id} onClick={()=>setShowNewLeads(false)}><div><strong>{customer.name}</strong><p>{customer.phone} · {customer.source || "未知来源"}</p><small>负责人：{customer.owner || "未分配"} · {customer.product}</small></div><Icon name="chevron" size={14}/></Link>)}</div>:<div className="new-lead-empty">新录入客户完成首次有效跟进后，会自动从这里消失。</div>}<Link className="new-lead-all" href="/leak-follow-stats" onClick={()=>setShowNewLeads(false)}>查看新数据漏跟统计 <Icon name="chevron" size={13}/></Link></div>}</div>}{user.permissions.includes("followup.view")&&<Link className="reminder-button" href="/reminders"><Icon name="bell"/><span>漏跟提醒</span><b>{reminderCount}</b></Link>}{user.permissions.includes("customer.edit")&&<Link className="primary" href="/customers/manage"><Icon name="plus" size={17}/>录入客户</Link>}</div></header><section className="content">{children}</section></main>
  </div>;
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return <Link className={active?"active":""} href={item.href}><Icon name={item.icon}/><span>{item.label}</span></Link>;
}
