"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";

type ReminderSettings = {
  scope_key: string; team_name: string | null; is_active: boolean; today_follow_enabled: boolean;
  overdue_enabled: boolean; inactive_enabled: boolean; inactive_days: number;
  feishu_followup_enabled: boolean; feishu_leak_enabled: boolean;
  morning_push_time: string; evening_push_time: string; night_push_time: string;
};

type FeishuBotSettings = {
  id: string; bot_name: string; bot_type: string; message_keyword: string | null; is_active: boolean;
  followup_enabled: boolean; leak_enabled: boolean; updated_by: string | null; created_at: string; updated_at: string;
  webhook_configured: boolean; secret_configured: boolean;
};

const errorText = (error: unknown) => error instanceof Error ? error.message : "操作失败，请稍后重试";

export default function ReminderSettingsPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [botSettings, setBotSettings] = useState<FeishuBotSettings | null>(null);
  const [tableReady, setTableReady] = useState(true);
  const [botTableReady, setBotTableReady] = useState(true);
  const [webhookInput, setWebhookInput] = useState("");
  const [secretInput, setSecretInput] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canManageBot = user ? ["admin", "boss"].includes(user.roleId) : false;

  async function refresh() {
    const response = await fetch("/api/reminder-settings", { cache: "no-store" });
    const result = await response.json() as { settings?: ReminderSettings; tableReady?: boolean; message?: string };
    if (!response.ok || !result.settings) throw new Error(result.message || "读取提醒设置失败");
    setSettings(result.settings);
    setTableReady(result.tableReady !== false);
  }

  const refreshBotSettings = useCallback(async () => {
    if (!canManageBot) return;
    const response = await fetch("/api/integrations/feishu/bot-settings", { cache: "no-store" });
    const result = await response.json() as { settings?: FeishuBotSettings; tableReady?: boolean; message?: string };
    if (!response.ok || !result.settings) throw new Error(result.message || "读取飞书机器人配置失败");
    setBotSettings(result.settings);
    setBotTableReady(result.tableReady !== false);
  }, [canManageBot]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh().catch((loadError) => setError(errorText(loadError))), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!canManageBot) return;
    const timer = window.setTimeout(() => void refreshBotSettings().catch((loadError) => setError(errorText(loadError))), 0);
    return () => window.clearTimeout(timer);
  }, [canManageBot, refreshBotSettings]);

  async function save() {
    if (!settings) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/reminder-settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          isActive: settings.is_active,
          todayFollowEnabled: settings.today_follow_enabled,
          overdueEnabled: settings.overdue_enabled,
          inactiveEnabled: settings.inactive_enabled,
          inactiveDays: settings.inactive_days,
          feishuFollowupEnabled: settings.feishu_followup_enabled,
          feishuLeakEnabled: settings.feishu_leak_enabled,
          morningPushTime: settings.morning_push_time,
          eveningPushTime: settings.evening_push_time,
          nightPushTime: settings.night_push_time,
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "保存提醒设置失败");
      await refresh();
      setNotice("提醒设置已保存。");
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function push(type: "followup" | "leak") {
    setBusy(true); setError("");
    try {
      const url = type === "followup"
        ? "/api/integrations/feishu/send-follow-up-reminders"
        : "/api/integrations/feishu/send-leak-follow-report";
      const response = await fetch(url, { method: "POST" });
      const result = await response.json() as { ok?: boolean; skipped?: boolean; message?: string };
      if (!response.ok) throw new Error(result.message || "推送失败");
      setNotice(result.skipped ? result.message || "已跳过推送" : result.ok ? "飞书推送成功。" : result.message || "飞书推送未成功，请检查机器人配置。");
    } catch (pushError) {
      setError(errorText(pushError));
    } finally {
      setBusy(false);
    }
  }

  async function saveBotSettings() {
    if (!botSettings) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/integrations/feishu/bot-settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          botName: botSettings.bot_name,
          botType: botSettings.bot_type,
          webhookUrl: webhookInput,
          secret: secretInput,
          messageKeyword: botSettings.message_keyword,
          isActive: botSettings.is_active,
          followupEnabled: botSettings.followup_enabled,
          leakEnabled: botSettings.leak_enabled,
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "保存飞书机器人配置失败");
      setWebhookInput("");
      setSecretInput("");
      await refreshBotSettings();
      setNotice("飞书机器人配置已保存。");
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: "is_active" | "today_follow_enabled" | "overdue_enabled" | "inactive_enabled" | "feishu_followup_enabled" | "feishu_leak_enabled") {
    setSettings((current) => current ? { ...current, [key]: !current[key] } : current);
  }

  function toggleBot(key: "is_active" | "followup_enabled" | "leak_enabled") {
    setBotSettings((current) => current ? { ...current, [key]: !current[key] } : current);
  }

  if (!settings) return <section className="panel"><div className="empty-state"><strong>正在读取提醒设置...</strong></div></section>;
  return <>
    <div className="page-heading"><div><span className="eyebrow">系统设置</span><h2>提醒设置</h2><p>统一配置跟进提醒、N 天未跟进提醒和飞书手动推送规则。</p></div><div className="page-heading-actions"><button disabled={busy} onClick={()=>void push("followup")}><Icon name="bell" size={15}/>推送跟进提醒</button><button disabled={busy} onClick={()=>void push("leak")}><Icon name="clock" size={15}/>推送漏跟统计</button><button className="primary" disabled={busy||!tableReady} onClick={()=>void save()}>{busy?"处理中...":"保存设置"}</button></div></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    {!tableReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>提醒设置表尚未创建</strong><p>请先执行 supabase/reminder-settings.sql，执行后刷新本页面。</p></div></div>}
    <div className="settings-tabs"><Link href="/assignment-settings">新客户分配设置</Link><Link href="/customer-flow-settings">客户流转设置</Link><Link className="active" href="/reminder-settings">提醒设置</Link><Link href="/channel-sources">渠道来源管理</Link></div>
    <section className="panel assignment-settings-panel">
      <div className="flow-setting-head"><span>设置项</span><span>开启状态</span><span>规则参数</span><span>规则说明</span></div>
      <ReminderRow title="提醒总开关" detail={`当前范围：${settings.team_name || "全部团队"}`} enabled={settings.is_active} onToggle={()=>toggle("is_active")} parameters={<span>控制本范围所有提醒口径</span>} description="关闭后，提醒页面不再生成今日、逾期和长期未跟进提醒。"/>
      <ReminderRow title="今日应跟进提醒" detail="根据下次跟进时间判断" enabled={settings.today_follow_enabled} onToggle={()=>toggle("today_follow_enabled")} parameters={<span>next_follow_at 为今天</span>} description="客户详情里设置的下次跟进时间落在今天时，进入漏跟提醒列表。"/>
      <ReminderRow title="逾期未跟进提醒" detail="计划时间已过仍未跟进" enabled={settings.overdue_enabled} onToggle={()=>toggle("overdue_enabled")} parameters={<span>next_follow_at 早于今天</span>} description="已超过计划跟进日期的客户会在提醒页面优先展示。"/>
      <ReminderRow title="长期未跟进提醒" detail="按最近跟进时间判断" enabled={settings.inactive_enabled} onToggle={()=>toggle("inactive_enabled")} parameters={<label>超过 <input type="number" min="1" value={settings.inactive_days} onChange={(event)=>setSettings({...settings,inactive_days:Number(event.target.value)})}/> 天未跟进</label>} description="默认 3 天未跟进提醒，可按团队调整为更严或更宽松。"/>
      <ReminderRow title="飞书跟进提醒" detail="手动推送到群机器人" enabled={settings.feishu_followup_enabled} onToggle={()=>toggle("feishu_followup_enabled")} parameters={<label>建议时间 <input type="time" value={settings.morning_push_time} onChange={(event)=>setSettings({...settings,morning_push_time:event.target.value})}/></label>} description="用于推送今日应跟进、已超时和长期未跟进客户。自动定时任务后续再接。"/>
      <ReminderRow title="飞书漏跟统计" detail="新数据漏跟日报" enabled={settings.feishu_leak_enabled} onToggle={()=>toggle("feishu_leak_enabled")} parameters={<><label>下午 <input type="time" value={settings.evening_push_time} onChange={(event)=>setSettings({...settings,evening_push_time:event.target.value})}/></label><label>晚上 <input type="time" value={settings.night_push_time} onChange={(event)=>setSettings({...settings,night_push_time:event.target.value})}/></label></>} description="用于推送第一天 8 遍、第二/三天早晚跟进和第 4 天换人建议。"/>
    </section>
    {canManageBot&&botSettings&&<section className="panel feishu-bot-panel">
      <div className="panel-head"><div><h3>飞书机器人配置</h3><p>Webhook 和签名密钥只在服务端保存，页面不回显明文。</p></div><button className="primary" disabled={busy||!botTableReady} onClick={()=>void saveBotSettings()}>{busy?"保存中...":"保存机器人"}</button></div>
      {!botTableReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>飞书机器人配置表尚未创建</strong><p>请先执行 supabase/feishu-bot-settings.sql，执行后刷新本页面。</p></div></div>}
      <div className="feishu-config-grid">
        <label>机器人名称<input value={botSettings.bot_name} onChange={(event)=>setBotSettings({...botSettings,bot_name:event.target.value})}/></label>
        <label>机器人类型<input value={botSettings.bot_type} onChange={(event)=>setBotSettings({...botSettings,bot_type:event.target.value})}/></label>
        <label className="span-2">Webhook 地址<input value={webhookInput} onChange={(event)=>setWebhookInput(event.target.value)} placeholder={botSettings.webhook_configured?"已配置，留空保持不变":"请输入飞书群机器人 Webhook"}/><small>{botSettings.webhook_configured?"当前 Webhook 已保存到服务端。":"尚未保存 Webhook。"}</small></label>
        <label>签名密钥<input value={secretInput} onChange={(event)=>setSecretInput(event.target.value)} placeholder={botSettings.secret_configured?"已配置，留空保持不变":"可选，开启签名时填写"}/><small>{botSettings.secret_configured?"当前签名密钥已保存。":"未配置签名密钥。"}</small></label>
        <label>消息关键词<input value={botSettings.message_keyword || ""} onChange={(event)=>setBotSettings({...botSettings,message_keyword:event.target.value})} placeholder="例如：盈川CRM"/></label>
      </div>
      <div className="feishu-switch-row">
        <button className={`crm-switch ${botSettings.is_active?"on":""}`} onClick={()=>toggleBot("is_active")}><i/>{botSettings.is_active?"机器人开启":"机器人关闭"}</button>
        <button className={`crm-switch ${botSettings.followup_enabled?"on":""}`} onClick={()=>toggleBot("followup_enabled")}><i/>{botSettings.followup_enabled?"跟进提醒开启":"跟进提醒关闭"}</button>
        <button className={`crm-switch ${botSettings.leak_enabled?"on":""}`} onClick={()=>toggleBot("leak_enabled")}><i/>{botSettings.leak_enabled?"漏跟统计开启":"漏跟统计关闭"}</button>
      </div>
      <div className="feishu-config-note"><span>当前只接飞书自定义群机器人</span><span>不接 OAuth</span><span>推送失败不影响保存客户或跟进</span><span>Webhook 不暴露给浏览器</span></div>
    </section>}
    <section className="panel flow-rule-note"><div className="panel-head"><div><h3>提醒边界</h3><p>本项只调整提醒口径，不改变客户负责人和客户池状态。</p></div></div><div><span>销售只看本人提醒</span><span>主管看本人和直属下属</span><span>管理员看全部提醒</span><span>飞书失败不影响主流程</span></div></section>
  </>;
}

function ReminderRow({ title, detail, enabled, onToggle, parameters, description }: { title: string; detail: string; enabled: boolean; onToggle: () => void; parameters: React.ReactNode; description: string }) {
  return <article className="flow-setting-row"><div><strong>{title}</strong><small>{detail}</small></div><button className={`crm-switch ${enabled?"on":""}`} onClick={onToggle}><i/>{enabled?"开启":"关闭"}</button><div className="flow-setting-parameters">{parameters}</div><p>{description}</p></article>;
}
