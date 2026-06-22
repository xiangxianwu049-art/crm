"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { lifecycleStages } from "@/lib/crm-data";
import { useCustomers } from "@/lib/customer-storage";
import { useAuth } from "@/lib/auth";
import { Customer } from "@/lib/crm-data";
import { appendCrmLog } from "@/lib/crm-logs";
import { CustomerAssignee, fetchCustomerAssignees } from "@/lib/supabase/crm-repository";
import { reportSupabaseError } from "@/lib/supabase/client";
import { EnhancedCustomerList } from "@/components/enhanced-customer-list";

type DuplicateCustomer = { id: string; name: string; owner: string; stage: string; pool: string };
type ChannelSource = { id: string; name: string; is_active: boolean };

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return "数据库操作失败，请稍后重试。";
}

export default function CustomerManagePage() {
  const { createCustomer } = useCustomers();
  const { user } = useAuth();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [assignees, setAssignees] = useState<CustomerAssignee[]>([]);
  const [sources, setSources] = useState<ChannelSource[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateCustomer[]>([]);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const canAssign = Boolean(user?.permissions.includes("customer.assign"));
  useEffect(() => {
    if (!canAssign) return;
    void fetchCustomerAssignees().then(setAssignees).catch((loadError) => reportSupabaseError("读取负责人列表失败", loadError));
  }, [canAssign]);
  useEffect(() => {
    void fetch("/api/channel-sources?active=1", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { channels?: ChannelSource[] };
        if (response.ok) setSources(result.channels || []);
      })
      .catch((loadError) => reportSupabaseError("读取渠道来源失败", loadError));
  }, []);

  async function checkPhone(phone: string) {
    const value = phone.trim();
    if (!value) return setDuplicates([]);
    setCheckingPhone(true);
    try {
      const response = await fetch(`/api/customers/duplicates?phone=${encodeURIComponent(value)}`, { cache: "no-store" });
      const result = await response.json() as { duplicates?: DuplicateCustomer[]; message?: string };
      if (!response.ok) throw new Error(result.message || "手机号查重失败");
      setDuplicates(result.duplicates || []);
    } catch (checkError) {
      setError(errorMessage(checkError));
    } finally {
      setCheckingPhone(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const selectedOwner = String(data.get("owner") || "").trim();
    const owner = user?.role === "销售员" ? user.username : selectedOwner;
    const selectedPool = String(data.get("pool") || (user?.roleId === "manager" ? "reassign" : "publicPool"));
    const customer: Customer = {
      id: crypto.randomUUID(),
      name: String(data.get("name")).trim(),
      company: String(data.get("company")).trim(),
      phone: String(data.get("phone")).trim(),
      product: String(data.get("product")),
      value: `¥ ${Number(data.get("value")).toLocaleString()}`,
      requestedAmount: Number(data.get("value")),
      stage: String(data.get("stage") || "新线索"),
      owner,
      ownerId: user?.role === "销售员" ? user.id : undefined,
      teamName: user?.role === "销售员" ? user.teamName : undefined,
      days: 0,
      lostDays: 0,
      level: String(data.get("level")),
      pool: owner ? "mine" : selectedPool === "reassign" ? "reassign" : "publicPool",
      reassignReason: !owner && selectedPool === "reassign" ? "待主管分配" : undefined,
      createdBy: user?.username,
      source: String(data.get("source") || "销售录入"),
      createdAt: new Date().toISOString().slice(0, 10),
    };

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      await createCustomer(customer);
      setNotice("信贷客户已成功写入 Supabase。");
      setDuplicates([]);
      form.reset();
      void appendCrmLog({
        customerId: customer.id,
        customerName: customer.name,
        operator: user?.name || "系统",
        action: "客户创建",
        reason: "客户资料录入系统",
      }).catch((logError) => console.warn("客户已保存，但操作日志写入失败", logError));
    } catch (submitError) {
      setError(`保存失败：${errorMessage(submitError)}`);
    } finally {
      setSubmitting(false);
    }
  }

  return <>
    <div className="page-heading"><div><span className="eyebrow">信贷销售业务管理</span><h2>客户管理</h2><p>录入信贷客户，并维护申请资料与销售阶段。</p></div><Link className="primary" href="/customers/import"><Icon name="plus" size={17}/>导入客户</Link></div>
    {notice && <div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error && <div className="login-error">{error}</div>}
    <div className="manage-grid"><form className="panel manage-form" onSubmit={submit}><div className="panel-head"><div><h3>录入信贷客户</h3><p>完善信息后保存到销售客户库</p></div></div><div className="form-grid"><label>客户姓名<input name="name" required placeholder="请输入客户姓名" /></label><label>联系电话<input name="phone" required placeholder="请输入联系电话" onBlur={(event)=>void checkPhone(event.currentTarget.value)}/>{checkingPhone&&<small className="duplicate-hint">正在查重...</small>}{duplicates.length>0&&<span className="duplicate-warning">发现 {duplicates.length} 条相同手机号：{duplicates.map((item)=>`${item.name} · ${item.owner} · ${item.stage} · ${item.pool}`).join("；")}</span>}</label><label className="span-2">单位 / 客户类型<input name="company" required placeholder="例如：个人客户、企业名称" /></label><label>客户来源<select name="source" defaultValue="销售录入">{sources.length?sources.map((source)=><option key={source.id} value={source.name}>{source.name}</option>):<><option>销售录入</option><option>表格导入</option><option>广告线索</option><option>渠道转介绍</option></>}</select></label><label>意向信贷产品<select name="product" defaultValue="个人信用贷"><option>个人信用贷</option><option>企业经营贷</option><option>房产抵押贷</option></select></label><label>申请金额<input name="value" type="number" required min="0" placeholder="0" /></label><label>销售阶段<select name="stage" defaultValue="新线索">{lifecycleStages.map((stage)=><option key={stage}>{stage}</option>)}</select></label><label>客户等级<select name="level" defaultValue="A"><option>S</option><option>A</option><option>B</option><option>C</option></select></label><label>负责人{canAssign?<select name="owner" defaultValue=""><option value="">暂不分配</option>{assignees.map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username}</option>)}</select>:<input value={`${user?.name || ""} · ${user?.username || ""}`} readOnly/>}</label>{canAssign&&<label>未分配时进入<select name="pool" defaultValue={user?.roleId==="manager"?"reassign":"publicPool"}><option value="reassign">再分配客户</option>{user?.roleId==="admin"&&<option value="publicPool">公共池客户</option>}</select></label>}</div><button className="primary submit-button" type="submit" disabled={submitting}><Icon name="plus" size={17}/>{submitting ? "正在写入..." : "保存客户"}</button></form><aside className="panel entry-guide"><h3>录入建议</h3><p>完整资料有助于团队判断客户资质并匹配信贷产品。</p><ul><li>核实申请金额与收入情况</li><li>明确客户意向信贷产品</li><li>及时更新销售阶段与跟进记录</li></ul></aside></div>
    <div className="customer-panel"><EnhancedCustomerList view="manage"/></div>
  </>;
}
