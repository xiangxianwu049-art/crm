"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";

type FlowSettings = {
  scope_key: string; team_name: string | null; is_active: boolean; auto_open_sea_enabled: boolean;
  inactive_days: number; lost_contact_days: number; auto_reassign_enabled: boolean; reassign_after_days: number;
};

const errorMessage = (error: unknown) => error instanceof Error ? error.message : "操作失败，请稍后重试";

export default function CustomerFlowSettingsPage() {
  const [settings, setSettings] = useState<FlowSettings | null>(null);
  const [tableReady, setTableReady] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/customer-flow-settings", { cache: "no-store" });
    const result = await response.json() as { settings?: FlowSettings; tableReady?: boolean; message?: string };
    if (!response.ok || !result.settings) throw new Error(result.message || "读取客户流转设置失败");
    setSettings(result.settings);
    setTableReady(result.tableReady !== false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh().catch((loadError) => setError(errorMessage(loadError))), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function save() {
    if (!settings) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/customer-flow-settings", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          isActive: settings.is_active, autoOpenSeaEnabled: settings.auto_open_sea_enabled,
          inactiveDays: settings.inactive_days, lostContactDays: settings.lost_contact_days,
          autoReassignEnabled: settings.auto_reassign_enabled, reassignAfterDays: settings.reassign_after_days,
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "保存客户流转设置失败");
      await refresh(); setNotice("客户流转设置已保存。");
    } catch (saveError) { setError(errorMessage(saveError)); } finally { setBusy(false); }
  }

  async function runNow() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/customer-flow/run", { method: "POST" });
      const result = await response.json() as { checked?: number; movedToOpenSea?: number; movedToReassign?: number; message?: string };
      if (!response.ok) throw new Error(result.message || "执行客户流转检查失败");
      setNotice(`检查 ${result.checked || 0} 位客户：转入公海 ${result.movedToOpenSea || 0} 位，转入再分配池 ${result.movedToReassign || 0} 位。`);
    } catch (runError) { setError(errorMessage(runError)); } finally { setBusy(false); }
  }

  function toggle(key: "is_active" | "auto_open_sea_enabled" | "auto_reassign_enabled") {
    setSettings((current) => current ? { ...current, [key]: !current[key] } : current);
  }

  if (!settings) return <section className="panel"><div className="empty-state"><strong>正在读取客户流转设置...</strong></div></section>;
  return <>
    <div className="page-heading"><div><span className="eyebrow">系统设置</span><h2>客户流转设置</h2><p>按团队配置公海回收和再分配规则，所有自动流转均记录操作日志。</p></div><div className="page-heading-actions"><button disabled={busy||!tableReady} onClick={()=>void runNow()}><Icon name="clock" size={15}/>立即检查流转</button><button className="primary" disabled={busy||!tableReady} onClick={()=>void save()}>{busy?"处理中...":"保存设置"}</button></div></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    {!tableReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>客户流转设置表尚未创建</strong><p>请先执行 supabase/customer-flow-settings.sql，执行后刷新本页面。</p></div></div>}
    <div className="settings-tabs"><Link href="/assignment-settings">新客户分配设置</Link><Link className="active" href="/customer-flow-settings">客户流转设置</Link><Link href="/reminder-settings">提醒设置</Link><Link href="/channel-sources">渠道来源管理</Link></div>
    <section className="panel assignment-settings-panel">
      <div className="flow-setting-head"><span>设置项</span><span>开启状态</span><span>规则参数</span><span>规则说明</span></div>
      <FlowRow title="客户流转总开关" detail={`当前范围：${settings.team_name || "全部团队"}`} enabled={settings.is_active} onToggle={()=>toggle("is_active")} parameters={<span>统一控制本范围自动流转</span>} description="关闭后只保留手动转移、领取和负责人变更。"/>
      <FlowRow title="公海自动回收" detail="长期未跟进客户自动释放" enabled={settings.auto_open_sea_enabled} onToggle={()=>toggle("auto_open_sea_enabled")} parameters={<><label>连续未跟进 <input type="number" min="1" value={settings.inactive_days} onChange={(event)=>setSettings({...settings,inactive_days:Number(event.target.value)})}/> 天</label><label>失联超过 <input type="number" min="1" value={settings.lost_contact_days} onChange={(event)=>setSettings({...settings,lost_contact_days:Number(event.target.value)})}/> 天</label></>} description="满足任一条件时转入公海，清空负责人，并写入客户流转日志。"/>
      <FlowRow title="第4天自动再分配" detail="新数据连续未有效跟出" enabled={settings.auto_reassign_enabled} onToggle={()=>toggle("auto_reassign_enabled")} parameters={<label>第 <input type="number" min="1" value={settings.reassign_after_days} onChange={(event)=>setSettings({...settings,reassign_after_days:Number(event.target.value)})}/> 天转入再分配池</label>} description="默认关闭：现有规则仅提醒主管。开启后，标记为需换人的客户会自动进入再分配池。"/>
    </section>
    <section className="panel flow-rule-note"><div className="panel-head"><div><h3>执行边界</h3><p>防止自动规则干扰已成交和贷后客户。</p></div></div><div><span>不自动流转“放款成功、贷后维护”阶段客户</span><span>主管仅检查本人和直属下属客户</span><span>管理员检查全部客户</span><span>每次自动流转写入操作日志</span></div></section>
  </>;
}

function FlowRow({ title, detail, enabled, onToggle, parameters, description }: { title: string; detail: string; enabled: boolean; onToggle: () => void; parameters: React.ReactNode; description: string }) {
  return <article className="flow-setting-row"><div><strong>{title}</strong><small>{detail}</small></div><button className={`crm-switch ${enabled?"on":""}`} onClick={onToggle}><i/>{enabled?"开启":"关闭"}</button><div className="flow-setting-parameters">{parameters}</div><p>{description}</p></article>;
}
