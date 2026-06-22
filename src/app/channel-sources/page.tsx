"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";

type ChannelSource = {
  id: string; name: string; category: string; team_name: string | null; is_active: boolean;
  sort_order: number; remark: string | null; created_by: string | null; created_at: string; updated_at: string;
};

type Draft = { name: string; category: string; teamName: string; sortOrder: number; remark: string; isActive: boolean };

const emptyDraft: Draft = { name: "", category: "广告投放", teamName: "", sortOrder: 100, remark: "", isActive: true };
const categories = ["广告投放", "渠道合作", "客户转介绍", "批量导入", "手动录入", "线下活动", "未分类"];
const msg = (error: unknown) => error instanceof Error ? error.message : "操作失败，请稍后重试";

export default function ChannelSourcesPage() {
  const { user } = useAuth();
  const [channels, setChannels] = useState<ChannelSource[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [editing, setEditing] = useState<ChannelSource | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/channel-sources", { cache: "no-store" });
    const result = await response.json() as { channels?: ChannelSource[]; tableReady?: boolean; message?: string };
    if (!response.ok || !result.channels) throw new Error(result.message || "读取渠道来源失败");
    setChannels(result.channels);
    setTableReady(result.tableReady !== false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh().catch((loadError) => setError(msg(loadError))), 0);
    return () => window.clearTimeout(timer);
  }, []);

  function openEditor(channel?: ChannelSource) {
    setEditing(channel || "new");
    setDraft(channel ? {
      name: channel.name,
      category: channel.category,
      teamName: channel.team_name || "",
      sortOrder: channel.sort_order,
      remark: channel.remark || "",
      isActive: channel.is_active,
    } : { ...emptyDraft, teamName: user?.roleId === "manager" ? user.teamName : "" });
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch(editing === "new" ? "/api/channel-sources" : `/api/channel-sources/${editing?.id}`, {
        method: editing === "new" ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "保存渠道来源失败");
      await refresh();
      setEditing(null);
      setNotice("渠道来源已保存。");
    } catch (saveError) {
      setError(msg(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(channel: ChannelSource) {
    try {
      const response = await fetch(`/api/channel-sources/${channel.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: !channel.is_active }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "更新渠道状态失败");
      await refresh();
      setNotice(`${channel.name} 已${channel.is_active ? "停用" : "启用"}。`);
    } catch (toggleError) {
      setError(msg(toggleError));
    }
  }

  async function remove(channel: ChannelSource) {
    if (!window.confirm(`确认删除渠道来源“${channel.name}”？已有客户的来源文字不会被删除。`)) return;
    try {
      const response = await fetch(`/api/channel-sources/${channel.id}`, { method: "DELETE" });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "删除渠道来源失败");
      await refresh();
      setNotice("渠道来源已删除。");
    } catch (deleteError) {
      setError(msg(deleteError));
    }
  }

  return <>
    <div className="page-heading"><div><span className="eyebrow">系统设置</span><h2>渠道来源管理</h2><p>统一维护客户来源，客户录入和自动分配规则会使用这里的渠道名称。</p></div><button className="primary" disabled={!tableReady} onClick={()=>openEditor()}><Icon name="plus" size={15}/>新增渠道</button></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    {!tableReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>渠道来源表尚未创建</strong><p>请先执行 supabase/channel-sources.sql，执行后刷新本页面。</p></div></div>}
    <div className="settings-tabs"><Link href="/assignment-settings">新客户分配设置</Link><Link href="/customer-flow-settings">客户流转设置</Link><Link href="/reminder-settings">提醒设置</Link><Link className="active" href="/channel-sources">渠道来源管理</Link></div>
    <section className="panel assignment-settings-panel">
      <div className="assignment-setting-head"><span>渠道来源</span><span>开启状态</span><span>渠道信息</span><span>操作</span></div>
      {channels.map((channel)=><article className="assignment-setting-row" key={channel.id}>
        <div><strong>{channel.name}</strong><small>排序：{channel.sort_order}</small></div>
        <button className={`crm-switch ${channel.is_active?"on":""}`} onClick={()=>void toggle(channel)}><i/>{channel.is_active?"开启":"关闭"}</button>
        <div className="assignment-rule-summary"><p>分类：{channel.category} · 适用团队：{channel.team_name || "全部团队"}</p><p>{channel.remark || "暂无备注"}</p><div><em>{channel.created_by || "system"}</em><em>{channel.updated_at ? new Date(channel.updated_at).toLocaleString("zh-CN", { hour12: false }) : "未同步时间"}</em></div></div>
        <div className="assignment-row-actions"><button disabled={!tableReady} onClick={()=>openEditor(channel)}>编辑</button><button disabled={!tableReady} className="danger" onClick={()=>void remove(channel)}>删除</button></div>
      </article>)}
      {!channels.length&&<div className="empty-state compact-empty"><strong>{tableReady?"暂无渠道来源":"执行迁移后可维护渠道来源"}</strong><p>系统默认保留销售录入、表格导入等基础来源。</p></div>}
    </section>
    {editing&&<div className="modal-backdrop"><form className="modal assignment-rule-modal" onSubmit={save}><div className="modal-head"><div><span className="eyebrow">渠道来源</span><h2>{editing==="new"?"新增渠道来源":"编辑渠道来源"}</h2></div><button type="button" onClick={()=>setEditing(null)}><Icon name="close" size={16}/></button></div>
      <div className="assignment-rule-form"><label>渠道名称<input required value={draft.name} onChange={(event)=>setDraft({...draft,name:event.target.value})} placeholder="例如：抖音广告"/></label><label>渠道分类<select value={draft.category} onChange={(event)=>setDraft({...draft,category:event.target.value})}>{categories.map((category)=><option key={category}>{category}</option>)}</select></label><label>适用团队<input value={user?.roleId==="manager"?user.teamName:draft.teamName} disabled={user?.roleId==="manager"} placeholder="留空表示全部团队" onChange={(event)=>setDraft({...draft,teamName:event.target.value})}/></label><label>排序<input type="number" value={draft.sortOrder} onChange={(event)=>setDraft({...draft,sortOrder:Number(event.target.value)})}/></label></div>
      <label>渠道备注<textarea value={draft.remark} onChange={(event)=>setDraft({...draft,remark:event.target.value})} placeholder="记录渠道说明、合作方或投放备注"/></label>
      <label className="modal-check"><input type="checkbox" checked={draft.isActive} onChange={(event)=>setDraft({...draft,isActive:event.target.checked})}/>启用该渠道来源</label>
      {error&&<div className="login-error">{error}</div>}<div className="modal-actions"><button type="button" onClick={()=>setEditing(null)}>取消</button><button className="primary" disabled={busy} type="submit">{busy?"保存中...":"保存渠道"}</button></div>
    </form></div>}
  </>;
}
