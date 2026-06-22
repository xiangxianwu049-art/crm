"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";
import { Customer, lifecycleStages } from "@/lib/crm-data";
import { useCustomers } from "@/lib/customer-storage";
import { fetchAllFollowRecords } from "@/lib/supabase/crm-repository";
import { useDirectory } from "@/lib/supabase/use-directory";

type FollowRecordRow = {
  id: string;
  customerId: string;
  customer: string;
  company: string;
  owner: string;
  method: string;
  content: string;
  next: string;
  date: string;
};

type SalesPerformanceRow = {
  key: string;
  name: string;
  username: string;
  roleId: string;
  teamName: string;
  totalCustomers: number;
  newCustomers: number;
  importantCustomers: number;
  applicationCount: number;
  approvedCount: number;
  loanCount: number;
  followCount: number;
  followedCustomerCount: number;
  phoneCount: number;
  inviteCount: number;
  disbursedAmount: number;
  expectedRevenue: number;
  expectedCommission: number;
  conversionRate: number;
  followRate: number;
  score: number;
};

const stageList: readonly string[] = lifecycleStages;
const bankStageIndex = stageList.indexOf("银行进件");

function isStageAtLeast(stage: string, index: number) {
  const current = stageList.indexOf(stage);
  return current >= index && index >= 0;
}

function isSameOwner(customer: Customer, username: string, displayName: string) {
  return customer.owner === username || customer.owner === displayName;
}

function parseAmount(customer: Customer) {
  if (typeof customer.requestedAmount === "number" && Number.isFinite(customer.requestedAmount)) return customer.requestedAmount;
  const raw = `${customer.value || ""}`.replace(/[^\d.]/g, "");
  return Number(raw) || 0;
}

function includesAny(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.includes(keyword));
}

function formatMoney(value: number) {
  if (value >= 10000) return `¥ ${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`;
  return `¥ ${Math.round(value).toLocaleString("zh-CN")}`;
}

function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

export default function Page() {
  const { user } = useAuth();
  const { allCustomers } = useCustomers();
  const { users } = useDirectory();
  const [followRecords, setFollowRecords] = useState<FollowRecordRow[]>([]);
  const [followError, setFollowError] = useState("");
  const todayKey = useMemo(() => new Date().toLocaleDateString("zh-CN"), []);

  useEffect(() => {
    void fetchAllFollowRecords()
      .then((records) => {
        setFollowRecords(records);
        setFollowError("");
      })
      .catch(() => setFollowError("跟进记录读取失败，当前表格已先按客户数据展示。"));
  }, []);

  const visibleUsers = useMemo(() => {
    if (!user) return [];
    if (["admin", "boss"].includes(user.roleId)) return users.filter((person) => person.active && ["manager", "sales"].includes(person.roleId));
    if (user.roleId === "manager") return users.filter((person) => person.active && (person.username === user.username || person.managerUsername === user.username));
    return users.filter((person) => person.username === user.username);
  }, [user, users]);

  const scopedCustomers = useMemo(() => {
    if (!user) return [];
    if (["admin", "boss"].includes(user.roleId)) return allCustomers;
    if (user.roleId === "manager") {
      const visibleNames = new Set(visibleUsers.flatMap((person) => [person.username, person.displayName]));
      return allCustomers.filter((customer) => visibleNames.has(customer.owner));
    }
    return allCustomers.filter((customer) => customer.owner === user.username || customer.owner === user.name);
  }, [allCustomers, user, visibleUsers]);

  const rows = useMemo(() => {
    const directoryRows = visibleUsers.map((person): SalesPerformanceRow => {
      const owned = scopedCustomers.filter((customer) => isSameOwner(customer, person.username, person.displayName));
      const ownerRecords = followRecords.filter((record) => record.owner === person.username || record.owner === person.displayName);
      const followedCustomerIds = new Set(ownerRecords.map((record) => record.customerId));
      const loanCustomers = owned.filter((customer) => customer.stage === "放款成功");
      const disbursedAmount = loanCustomers.reduce((sum, customer) => sum + parseAmount(customer), 0);
      const followText = ownerRecords.map((record) => `${record.method} ${record.content}`).join("\n");
      const phoneCount = ownerRecords.filter((record) => includesAny(`${record.method} ${record.content}`, ["电话", "接通", "未接", "无人接", "关机"])).length;
      const inviteCount = ownerRecords.filter((record) => includesAny(`${record.method} ${record.content}`, ["约面谈", "面谈", "到店", "到现场", "客户到现场", "上门"])).length;
      const applicationCount = owned.filter((customer) => isStageAtLeast(customer.stage, bankStageIndex)).length;
      const approvedCount = owned.filter((customer) => ["已批复", "放款成功", "贷后维护"].includes(customer.stage)).length;
      const conversionRate = owned.length ? loanCustomers.length / owned.length * 100 : 0;
      const followRate = owned.length ? followedCustomerIds.size / owned.length * 100 : 0;
      return {
        key: person.id,
        name: person.displayName,
        username: person.username,
        roleId: person.roleId,
        teamName: person.teamName,
        totalCustomers: owned.length,
        newCustomers: owned.filter((customer) => customer.createdAt && new Date(customer.createdAt).toLocaleDateString("zh-CN") === todayKey).length,
        importantCustomers: owned.filter((customer) => customer.level === "A").length,
        applicationCount,
        approvedCount,
        loanCount: loanCustomers.length,
        followCount: ownerRecords.length,
        followedCustomerCount: followedCustomerIds.size,
        phoneCount,
        inviteCount,
        disbursedAmount,
        expectedRevenue: disbursedAmount * 0.03,
        expectedCommission: disbursedAmount * 0.015,
        conversionRate,
        followRate,
        score: loanCustomers.length * 60 + approvedCount * 25 + applicationCount * 15 + inviteCount * 8 + ownerRecords.length + (followText.includes("已签约") ? 20 : 0),
      };
    });

    const knownOwners = new Set(visibleUsers.flatMap((person) => [person.username, person.displayName]));
    const unknownOwners = Array.from(new Set(scopedCustomers.map((customer) => customer.owner).filter((owner) => owner && !knownOwners.has(owner))));
    const orphanRows = unknownOwners.map((owner): SalesPerformanceRow => {
      const owned = scopedCustomers.filter((customer) => customer.owner === owner);
      const ownerRecords = followRecords.filter((record) => record.owner === owner);
      const followedCustomerIds = new Set(ownerRecords.map((record) => record.customerId));
      const loanCustomers = owned.filter((customer) => customer.stage === "放款成功");
      const disbursedAmount = loanCustomers.reduce((sum, customer) => sum + parseAmount(customer), 0);
      const applicationCount = owned.filter((customer) => isStageAtLeast(customer.stage, bankStageIndex)).length;
      const approvedCount = owned.filter((customer) => ["已批复", "放款成功", "贷后维护"].includes(customer.stage)).length;
      return {
        key: owner,
        name: owner || "未分配",
        username: owner || "unassigned",
        roleId: "未知",
        teamName: "未匹配员工",
        totalCustomers: owned.length,
        newCustomers: owned.filter((customer) => customer.createdAt && new Date(customer.createdAt).toLocaleDateString("zh-CN") === todayKey).length,
        importantCustomers: owned.filter((customer) => customer.level === "A").length,
        applicationCount,
        approvedCount,
        loanCount: loanCustomers.length,
        followCount: ownerRecords.length,
        followedCustomerCount: followedCustomerIds.size,
        phoneCount: ownerRecords.filter((record) => includesAny(`${record.method} ${record.content}`, ["电话", "接通", "未接", "无人接", "关机"])).length,
        inviteCount: ownerRecords.filter((record) => includesAny(`${record.method} ${record.content}`, ["约面谈", "面谈", "到店", "到现场", "客户到现场", "上门"])).length,
        disbursedAmount,
        expectedRevenue: disbursedAmount * 0.03,
        expectedCommission: disbursedAmount * 0.015,
        conversionRate: owned.length ? loanCustomers.length / owned.length * 100 : 0,
        followRate: owned.length ? followedCustomerIds.size / owned.length * 100 : 0,
        score: loanCustomers.length * 60 + approvedCount * 25 + applicationCount * 15 + ownerRecords.length,
      };
    });

    return [...directoryRows, ...orphanRows]
      .filter((row) => row.totalCustomers || row.followCount || ["manager", "sales"].includes(row.roleId))
      .sort((a, b) => b.score - a.score);
  }, [followRecords, scopedCustomers, todayKey, visibleUsers]);

  const totals = useMemo(() => ({
    customers: scopedCustomers.length,
    applications: scopedCustomers.filter((customer) => isStageAtLeast(customer.stage, bankStageIndex)).length,
    loans: scopedCustomers.filter((customer) => customer.stage === "放款成功").length,
    loanAmount: scopedCustomers.filter((customer) => customer.stage === "放款成功").reduce((sum, customer) => sum + parseAmount(customer), 0),
    follows: followRecords.filter((record) => scopedCustomers.some((customer) => customer.id === record.customerId)).length,
    invites: followRecords.filter((record) => scopedCustomers.some((customer) => customer.id === record.customerId) && includesAny(`${record.method} ${record.content}`, ["约面谈", "面谈", "到店", "到现场", "客户到现场", "上门"])).length,
  }), [followRecords, scopedCustomers]);

  const productSummary = useMemo(() => {
    const products = Array.from(new Set(scopedCustomers.map((customer) => customer.product || "未填写产品")));
    return products.map((product) => ({ product, count: scopedCustomers.filter((customer) => (customer.product || "未填写产品") === product).length })).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [scopedCustomers]);

  const stageSummary = stageList.map((stage) => ({ stage, count: scopedCustomers.filter((customer) => customer.stage === stage).length }));

  return <>
    <div className="page-heading">
      <div><span className="eyebrow">业务管理</span><h2>销售分析</h2><p>按业务员统计客户、跟进、邀约、进件、批复和放款表现。</p></div>
    </div>
    {followError && <div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>跟进数据暂未完整</strong><p>{followError}</p></div></div>}
    <div className="metrics compact-metrics">
      {[
        ["客户总量", totals.customers, "当前权限范围"],
        ["银行进件", totals.applications, "进件及后续阶段"],
        ["放款成功", totals.loans, formatMoney(totals.loanAmount)],
        ["跟进次数", totals.follows, `${totals.invites} 次邀约/到店`],
      ].map(([label, value, sub], index) => <article className="metric-card" key={label}>
        <div className={`metric-icon metric-${index}`}><Icon name="chart"/></div><p>{label}</p><h3>{value}</h3><span>{sub}</span>
      </article>)}
    </div>
    <section className="panel sales-performance-panel">
      <div className="panel-head"><div><h3>销售业绩排行</h3><p>参考传统金融 CRM 的审计表口径，重点看执行、进件、邀约和放款。</p></div><span className="period-label">实时数据</span></div>
      <div className="sales-performance-table">
        <div className="sales-performance-head">
          <span>销售</span><span>客户</span><span>新数据</span><span>重点</span><span>进件</span><span>批复</span><span>放款</span><span>放款金额</span><span>预计创收</span><span>预计佣金</span><span>跟进</span><span>电话</span><span>邀约</span><span>转化率</span>
        </div>
        {rows.map((row, index) => <div className="sales-performance-row" key={row.key}>
          <div className="sales-person-cell"><b className={`rank rank-${index + 1}`}>{index + 1}</b><div><strong>{row.name}</strong><p>{row.username} · {row.teamName} · {row.roleId}</p></div></div>
          <span>{row.totalCustomers}</span><span>{row.newCustomers}</span><span>{row.importantCustomers}</span><span>{row.applicationCount}</span><span>{row.approvedCount}</span><span>{row.loanCount}</span><span>{formatMoney(row.disbursedAmount)}</span><span>{formatMoney(row.expectedRevenue)}</span><span>{formatMoney(row.expectedCommission)}</span><span>{row.followCount}</span><span>{row.phoneCount}</span><span>{row.inviteCount}</span><span>{formatPercent(row.conversionRate)}</span>
        </div>)}
        {!rows.length && <div className="empty-state compact-empty"><strong>暂无销售分析数据</strong><p>录入客户并提交跟进后，这里会自动形成排行。</p></div>}
      </div>
    </section>
    <div className="dashboard-grid sales-analysis-bottom">
      <section className="panel">
        <div className="panel-head"><div><h3>销售执行摘要</h3><p>用于主管快速判断业务员有没有持续推进。</p></div></div>
        <div className="summary-panel">
          {rows.slice(0, 5).map((row) => <div className="sales-execution-row" key={row.key}>
            <div><strong>{row.name}</strong><p>跟进覆盖 {formatPercent(row.followRate)} · 转化 {formatPercent(row.conversionRate)}</p></div>
            <div className="rank-progress"><div><i style={{ width: `${Math.min(row.followRate, 100)}%` }}/></div><small>{row.followedCustomerCount}/{row.totalCustomers}</small></div>
          </div>)}
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><div><h3>阶段与产品分布</h3><p>看当前团队主要卡在哪些业务阶段。</p></div></div>
        <div className="sales-distribution-grid">
          <div>{stageSummary.map((item) => <div className="summary-row" key={item.stage}><span>{item.stage}</span><strong>{item.count} 位</strong></div>)}</div>
          <div>{productSummary.map((item) => <div className="summary-row" key={item.product}><span>{item.product}</span><strong>{item.count} 位</strong></div>)}</div>
        </div>
      </section>
    </div>
  </>;
}
