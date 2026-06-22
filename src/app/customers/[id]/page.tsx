"use client";

import { FormEvent, useEffect, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { lifecycleStages } from "@/lib/crm-data";
import { useCustomers } from "@/lib/customer-storage";
import { useAuth } from "@/lib/auth";
import { appendCrmLog, isCustomerTransferLog, useCrmLogs } from "@/lib/crm-logs";
import { AiSalesAnalysis } from "@/lib/ai-sales-assistant";
import { analyzeCustomer } from "@/lib/ai-provider-adapters";
import type { AIAnalysisMode, AIProvider } from "@/lib/ai/types";
import { CustomerAssignee, fetchAiAnalyses, fetchCustomerAssignees, fetchCustomerNote, fetchFollowRecords, insertFollowRecord, upsertCustomerNote } from "@/lib/supabase/crm-repository";
import { isSupabaseConfigured, reportSupabaseError } from "@/lib/supabase/client";

const tags = ["事业编", "公务员", "医生", "教师", "公积金", "房产", "车产", "打卡工资", "重组客户"];
const quickActions = ["电话未接通", "暂时不需要", "在忙晚点联系", "无人接", "黑名单", "空号", "外地", "停机", "关机", "风险客户", "已签约"];
type RecordItem = { id: string; action: string; note: string; user: string; time: string; method?: string; result?: string; nextFollowAt?: string };
type TransferTarget = "important" | "reassign" | "openSea" | "publicPool" | "assign";
const aiProviderLabels: Record<AIProvider, string> = { deepseek: "DeepSeek", qwen: "通义千问", doubao: "豆包", openai: "OpenAI" };

type CustomerAnalysisView = { summary: string; tags: string[]; opportunities: string[]; nextSteps: string[] };

function legacySection(text: string, title: string) {
  const marker = `【${title}】`;
  const start = text.indexOf(marker);
  if (start < 0) return "";
  const contentStart = start + marker.length;
  const next = text.indexOf("【", contentStart);
  return text.slice(contentStart, next < 0 ? text.length : next).trim();
}

function concise(value: string, limit = 150) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

function pointList(value: string) {
  return value
    .replace(/\r/g, "")
    .split(/\n+|(?=\d+[.、])/)
    .map((item) => item.replace(/^[-•*\s\d.、]+/, "").trim())
    .filter(Boolean)
    .map((item) => concise(item, 90))
    .slice(0, 3);
}

function legacyCustomerAnalysis(text: string): CustomerAnalysisView {
  const judgment = legacySection(text, "一句话判断") || legacySection(text, "策略判断") || concise(text, 180);
  const state = legacySection(text, "客户当前状态") || legacySection(text, "客户当前阶段");
  const pain = legacySection(text, "最大卡点");
  const action = legacySection(text, "当前最该做的动作") || legacySection(text, "下一步建议") || legacySection(text, "下一步优先动作");
  const nextPlan = legacySection(text, "下一步跟进计划");
  const tags = [
    [/费用|价格|服务费/, "费用敏感"], [/隐私|保密|家人|配偶/, "重视隐私"], [/公积金/, "关注公积金"],
    [/负债较高|高负债|负债压力/, "负债较高"], [/资料不足|资料缺口|未提交资料/, "需要补资料"],
    [/面谈|到店|邀约/, "有面谈机会"], [/事业单位|公务员|单位稳定/, "单位稳定"], [/征信/, "需核实征信"],
  ].filter(([pattern]) => (pattern as RegExp).test(text)).map(([, label]) => label as string).slice(0, 6);
  const opportunities = [
    /需求真实|需求明确|资金压力|债务压力/.test(text) ? "客户存在真实资金或债务调整需求" : "",
    /公积金|事业单位|公务员|单位稳定/.test(text) ? "客户资质信息具备继续核实价值" : "",
    /兴趣|倾向|愿意|面谈|到店/.test(text) ? "客户对方案或进一步沟通存在兴趣" : "",
  ].filter(Boolean).slice(0, 3);
  const summary = [
    concise(judgment, 180),
    state ? `客户当前${concise(state, 100)}。` : "",
    pain ? `主要存在[[pain:${concise(pain, 110)}]]。` : "",
    /兴趣|倾向|愿意/.test(text) ? "客户对方案[[interest:表现出一定兴趣]]。" : "",
    action ? `建议[[next:${concise(action, 130)}]]。` : "",
  ].filter(Boolean).join("");
  const nextSteps = [...pointList(action), ...pointList(nextPlan)].filter((item, index, values) => values.indexOf(item) === index).slice(0, 3);
  return { summary, tags, opportunities, nextSteps };
}

function parseCustomerAnalysis(text: string): CustomerAnalysisView {
  if (!text) return { summary: "", tags: [], opportunities: [], nextSteps: [] };
  try {
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    const parsed = JSON.parse(jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned) as { customerAnalysis?: Partial<CustomerAnalysisView> };
    if (!parsed.customerAnalysis?.summary) throw new Error("旧版分析格式");
    return {
      summary: concise(String(parsed.customerAnalysis.summary), 420),
      tags: Array.isArray(parsed.customerAnalysis.tags) ? parsed.customerAnalysis.tags.map((item) => concise(String(item), 12)).filter(Boolean).slice(0, 6) : [],
      opportunities: Array.isArray(parsed.customerAnalysis.opportunities) ? parsed.customerAnalysis.opportunities.map((item) => concise(String(item), 60)).filter(Boolean).slice(0, 3) : [],
      nextSteps: Array.isArray(parsed.customerAnalysis.nextSteps) ? parsed.customerAnalysis.nextSteps.map((item) => concise(String(item), 60)).filter(Boolean).slice(0, 3) : [],
    };
  } catch {
    return legacyCustomerAnalysis(text);
  }
}

function highlightedSummary(text: string) {
  const nodes: ReactNode[] = [];
  const pattern = /\[\[(pain|need|hope|interest|risk|next):([^\]]+)\]\]/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    nodes.push(<span className={`ai-keyword ai-keyword-${match[1]}`} key={`${index}-${match[1]}`}>{match[2]}</span>);
    cursor = index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function formatDetailTime(value?: string) {
  if (!value) return "暂无跟进";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { allCustomers, saveCustomers } = useCustomers();
  const { user } = useAuth();
  const logs = useCrmLogs();
  const customer = allCustomers.find((item) => item.id === id);
  const canView = user?.role !== "销售员" || Boolean(customer && [user.username, user.name].includes(customer.owner)) || customer?.pool === "openSea";
  const [customerNote, setCustomerNote] = useState("");
  const [noteNotice, setNoteNotice] = useState("");
  const [noteFailed, setNoteFailed] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [followNote, setFollowNote] = useState("");
  const [followNextAt, setFollowNextAt] = useState("");
  const [followModalOpen, setFollowModalOpen] = useState(false);
  const followMethod = "电话";
  const [followResult, setFollowResult] = useState("未接通");
  const [modal, setModal] = useState<"transfer" | "owner" | null>(null);
  const [transferTarget, setTransferTarget] = useState<TransferTarget>("important");
  const [selectedOwner, setSelectedOwner] = useState("");
  const [assignees, setAssignees] = useState<CustomerAssignee[]>([]);
  const [transferReason, setTransferReason] = useState("");
  const [nextFollowAt, setNextFollowAt] = useState("");
  const [stageTarget, setStageTarget] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisHistory, setAnalysisHistory] = useState<AiSalesAnalysis[]>([]);
  const [aiError, setAiError] = useState("");
  const [analysisMode, setAnalysisMode] = useState<AIAnalysisMode>("auto");
  const [selectedProvider, setSelectedProvider] = useState<AIProvider>("deepseek");
  const [followRecords, setFollowRecords] = useState<RecordItem[]>([]);
  const [transferNotice, setTransferNotice] = useState("");
  const [transferError, setTransferError] = useState("");
  const [transferring, setTransferring] = useState(false);
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    void Promise.allSettled([fetchCustomerNote(id), fetchFollowRecords(id), fetchAiAnalyses(id)])
      .then(([note, follows, analyses]) => {
        if (note.status === "fulfilled") {
          setCustomerNote(note.value.content);
          if (!note.value.tableReady) {
            setNoteFailed(true);
            setNoteNotice("客户备注表尚未创建，请先在 Supabase 执行 customer-notes.sql。");
          }
        }
        else reportSupabaseError("读取客户备注失败", note.reason);
        if (follows.status === "fulfilled") setFollowRecords(follows.value);
        else reportSupabaseError("读取跟进记录失败", follows.reason);
        if (analyses.status === "fulfilled") setAnalysisHistory(analyses.value);
        else reportSupabaseError("读取 AI 分析失败", analyses.reason);
      });
  }, [id]);
  useEffect(() => {
    if (!user?.permissions.includes("customer.assign")) return;
    void fetchCustomerAssignees().then((people) => {
      setAssignees(people);
      setSelectedOwner((owner) => owner || people[0]?.username || "");
    }).catch((error) => reportSupabaseError("读取可分配员工失败", error));
  }, [user?.permissions]);
  if (!customer || !canView) return <div className="empty-state"><strong>客户不存在或无权访问</strong></div>;

  const current = customer;
  const canTransfer = Boolean(user?.permissions.includes("customer.assign"));
  const canEditCustomer = Boolean(user?.permissions.includes("customer.edit")) && (user?.role !== "销售员" || [user.username, user.name].includes(current.owner));
  const canCreateFollow = Boolean(user?.permissions.includes("followup.create")) && (user?.role !== "销售员" || [user.username, user.name].includes(current.owner));
  function addActivity(action: string, note: string) {
    void appendCrmLog({ customerId: current.id, customerName: current.name, operator: user?.name || current.owner, action, reason: note }).catch((error) => reportSupabaseError("写入客户活动日志失败", error));
  }
  function addFollowRecord(note: string, selectedNextFollowAt: string) {
    if (!canCreateFollow) return;
    const next = [{ id: crypto.randomUUID(), action: "跟进备注", note, user: user?.name || current.owner, time: "刚刚", method: followMethod, result: followResult, nextFollowAt: selectedNextFollowAt || undefined }, ...followRecords];
    setFollowRecords(next);
    void insertFollowRecord(current.id, next[0], selectedNextFollowAt || null, { method: followMethod, result: followResult }).catch((error) => reportSupabaseError("提交跟进记录失败", error));
    void saveCustomers(allCustomers.map((item) => item.id === current.id ? { ...item, days: 0, lostDays: 0, nextFollowAt: selectedNextFollowAt || undefined } : item)).catch((error) => reportSupabaseError("更新客户跟进时间失败", error));
  }
  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditCustomer) return;
    const data = new FormData(event.currentTarget);
    void saveCustomers(allCustomers.map((item) => item.id === current.id ? { ...item,
      name: String(data.get("name")), phone: String(data.get("phone")), wechat: String(data.get("wechat")), company: String(data.get("company")),
      occupation: String(data.get("occupation")), providentFund: String(data.get("providentFund")), monthlyIncome: `¥ ${Number(data.get("monthlyIncome")).toLocaleString()}`,
      totalDebt: `¥ ${Number(data.get("totalDebt")).toLocaleString()}`, onlineLoan: `¥ ${Number(data.get("onlineLoan")).toLocaleString()}`, creditCardDebt: `¥ ${Number(data.get("creditCardDebt")).toLocaleString()}`,
      inquiryCount: Number(data.get("inquiryCount")), level: String(data.get("level")),
    } : item)).catch((error) => reportSupabaseError("保存客户资料失败", error));
    addActivity("更新客户资料", "客户基础资料与信贷信息已更新。");
  }
  function toggleTag(tag: string) {
    if (!canEditCustomer) return;
    const nextTags = current.tags?.includes(tag) ? current.tags.filter((item) => item !== tag) : [...(current.tags || []), tag];
    void saveCustomers(allCustomers.map((item) => item.id === current.id ? { ...item, tags: nextTags } : item)).catch((error) => reportSupabaseError("保存客户标签失败", error));
    addActivity("更新客户标签", `${current.tags?.includes(tag) ? "移除" : "添加"}标签：${tag}`);
  }
  function updateCustomer(changes: Partial<typeof current>) {
    return saveCustomers(allCustomers.map((item) => item.id === current.id ? { ...item, ...changes } : item));
  }
  function logFlow(action: string, reason: string) {
    return appendCrmLog({ customerId: current.id, customerName: current.name, operator: user?.name || "系统", action, reason });
  }
  function changeStage() {
    const nextStage = stageTarget || current.stage;
    if (nextStage === current.stage) return;
    void updateCustomer({ stage: nextStage }).catch((error) => reportSupabaseError("更新业务阶段失败", error));
    void appendCrmLog({ customerId: current.id, customerName: current.name, operator: user?.name || current.owner, action: `业务阶段变更：${current.stage} → ${nextStage}`, reason: "客户详情页手动推进业务阶段" }).catch((error) => reportSupabaseError("写入阶段变更日志失败", error));
    setStageTarget("");
  }
  async function saveCustomerNote() {
    if (!canEditCustomer || noteSaving) return;
    setNoteSaving(true);
    setNoteNotice("");
    setNoteFailed(false);
    try {
      await upsertCustomerNote(current.id, customerNote);
      setNoteNotice("客户备注已保存");
      try {
        await appendCrmLog({ customerId: current.id, customerName: current.name, operator: user?.name || current.owner, action: "保存客户备注", reason: "更新长期客户背景备注" });
      } catch {
        setNoteFailed(true);
        setNoteNotice("客户备注已保存，但操作日志写入失败");
      }
    } catch (error) {
      setNoteFailed(true);
      setNoteNotice(error instanceof Error ? error.message : "保存客户备注失败");
    } finally {
      setNoteSaving(false);
    }
  }
  async function claimCustomer() {
    const owner = user?.username || "未分配";
    setTransferError("");
    setTransferring(true);
    try {
      await updateCustomer({ pool: "mine", owner, ownerId: user?.id, teamName: user?.teamName, reassignReason: undefined, days: 0, lostDays: 0 });
      await logFlow("领取客户", `从公海领取，自动进入我的客户；负责人变更为${owner}`);
      setTransferNotice("客户领取成功，流转日志已记录。");
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : "领取客户失败");
    } finally {
      setTransferring(false);
    }
  }
  function openTransfer(target: TransferTarget = "important") {
    setTransferTarget(target);
    setSelectedOwner(current.owner === "未分配" ? assignees[0]?.username || "" : current.owner);
    setTransferReason("");
    setNextFollowAt("");
    setModal("transfer");
  }
  function openOwnerChange() {
    setSelectedOwner(current.owner === "未分配" ? assignees[0]?.username || "" : current.owner);
    setTransferReason("");
    setModal("owner");
  }
  async function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferError("");
    setTransferNotice("");
    setTransferring(true);
    try {
      const requiresOwner = modal === "owner" || transferTarget === "assign" || (transferTarget === "important" && current.owner === "未分配");
      if (requiresOwner && !selectedOwner) throw new Error("请选择需要接收客户的负责人");
      if (modal === "owner") {
        const previousOwner = current.owner;
        const reason = transferReason.trim() || `${previousOwner} → ${selectedOwner}`;
        await updateCustomer({ owner: selectedOwner, pool: current.pool === "important" ? "important" : "mine", reassignReason: undefined, days: 0, lostDays: 0 });
        await logFlow("更换负责人", reason);
        setTransferNotice("负责人更换成功，流转日志已记录。");
        setModal(null);
        return;
      }
      const reason = transferReason.trim() || "管理层手动调整客户归属";
      let action = "";
      let changes: Partial<typeof current> = {};
      let logReason = reason;
      if (transferTarget === "important") {
        action = "转为重要客户";
        changes = { pool: "important", owner: current.owner === "未分配" ? selectedOwner : current.owner, nextFollowAt: nextFollowAt || current.nextFollowAt };
      } else if (transferTarget === "openSea") {
        action = "进入公海";
        changes = { pool: "openSea", owner: "未分配", ownerId: undefined, nextFollowAt: undefined };
      } else if (transferTarget === "reassign") {
        action = "转入再分配池";
        changes = { pool: "reassign", owner: "未分配", ownerId: undefined, reassignReason: reason, nextFollowAt: undefined };
      } else if (transferTarget === "publicPool") {
        action = "转入公共池";
        changes = { pool: "publicPool", owner: "未分配", ownerId: undefined, nextFollowAt: undefined };
      } else {
        const assignee = assignees.find((person) => person.username === selectedOwner);
        action = "指定销售";
        changes = { pool: "mine", owner: selectedOwner, ownerId: assignee?.id, teamName: assignee?.teamName, reassignReason: undefined, days: 0, lostDays: 0, nextFollowAt: undefined };
        logReason = `${reason}；负责人变更为${assignee?.displayName || selectedOwner}（${selectedOwner}）`;
      }
      await updateCustomer(changes);
      await logFlow(action, logReason);
      setTransferNotice(`${action}成功，流转日志已记录。`);
      setModal(null);
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : "客户转移失败");
    } finally {
      setTransferring(false);
    }
  }
  function submitFollow() {
    if (!followNote.trim()) return;
    addFollowRecord(followNote.trim(), followNextAt);
    setFollowNote("");
    setFollowNextAt("");
    setFollowModalOpen(false);
  }
  function selectQuickAction(action: string) {
    const note = quickNote(action);
    const resultMap: Record<string, string> = { "电话未接通": "未接通", "暂时不需要": "明确拒绝", "在忙晚点联系": "客户考虑", "无人接": "无人接", "空号": "空号", "停机": "停机", "关机": "关机", "已签约": "已接通" };
    if (resultMap[action]) setFollowResult(resultMap[action]);
    setFollowNote((currentNote) => currentNote.trim() ? `${currentNote.trim()}；${note}` : note);
  }
  const allFollowRecords = followRecords;
  const customerLogs = logs.filter((log) => log.customerId === current.id && log.action !== "AI重新分析客户");
  const customerTransferLogs = customerLogs.filter(isCustomerTransferLog);
  const latestAnalysis = analysisHistory[0];
  async function runAiAnalysis() {
    if (analyzing) return;
    setAiError("");
    setAnalyzing(true);
    try {
      const result = await analyzeCustomer(current.id, { analysisMode, provider: selectedProvider, analysisType: "customer_analysis" });
      const next = [result, ...analysisHistory].slice(0, 5);
      setAnalysisHistory(next);
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI分析失败，请稍后重试";
      setAiError(message);
      reportSupabaseError("AI 分析失败", error);
    } finally {
      setAnalyzing(false);
    }
  }
  const analysisText = latestAnalysis?.finalOutput || latestAnalysis?.analysisText || latestAnalysis?.summary || latestAnalysis?.profile || latestAnalysis?.script || "";
  const customerAnalysis = parseCustomerAnalysis(analysisText);
  const isOwnerUnfollowed = Boolean(current.isUnfollowedByCurrentOwner);
  const followSituation = isOwnerUnfollowed ? "接手后未跟进" : current.days > 0 ? `${current.days}天未跟进` : "今日已跟进";
  return <>
    <div className="detail-command-bar practical-detail-header">
      <div><span className="eyebrow">客户编号 · {current.id}</span><h2>{current.name}<b>{current.stage}</b>{current.pool==="important"&&<em>重要客户</em>}</h2></div>
      <div className="detail-command-actions">{current.pool==="openSea"&&<button disabled={transferring} className="claim-action" onClick={()=>void claimCustomer()}>领取客户</button>}<button className="primary-action" disabled={!canCreateFollow} onClick={()=>setFollowModalOpen(true)}>新增跟进</button></div>
    </div>
    {transferNotice&&<div className="success-notice">{transferNotice}<button onClick={()=>setTransferNotice("")}><Icon name="close" size={15}/></button></div>}
    {transferError&&<div className="login-error">{transferError}</div>}
    {isOwnerUnfollowed&&<div className="practical-owner-alert"><Icon name="bell" size={16}/><strong>当前负责人接手后尚未跟进</strong><span>建议立即联系客户并记录沟通情况。</span><button onClick={()=>setFollowModalOpen(true)}>立即跟进</button></div>}

    <section className="customer-core-strip">
      <div><span>客户姓名</span><strong>{current.name}</strong></div><div><span>手机号</span><strong>{current.phone || "未填写"}</strong></div>
      <div><span>产品 / 金额</span><strong>{current.product || "未填写"}<small>{current.value || "¥0"}</small></strong></div><div><span>状态</span><strong><em>{current.stage}</em></strong></div>
      <div><span>负责人</span><strong>{current.owner || "未分配"}</strong></div><div><span>来源渠道</span><strong>{current.source || "未填写"}</strong></div>
      <div><span>最近跟进时间</span><strong className={isOwnerUnfollowed?"danger-text":""}>{formatDetailTime(current.lastFollowAt)}</strong></div><div><span>跟进情况</span><strong className={isOwnerUnfollowed?"danger-text":""}>{followSituation}</strong></div>
    </section>

    <div className="practical-detail-layout">
      <main className="practical-detail-main">
        <section className="panel detail-ai-bottom ai-simple-panel practical-ai-analysis">
        <header className="ai-simple-head"><div><h3>AI沟通分析</h3><p>{analyzing?(analysisMode==="multi"?"正在生成综合沟通摘要…":"正在分析客户沟通内容…"):latestAnalysis?`分析时间：${latestAnalysis.completedAt}`:"尚未生成客户分析"}</p></div><button onClick={runAiAnalysis} disabled={analyzing}>{analyzing?"分析中…":"重新分析"}</button></header>
        {aiError&&<div className="ai-analysis-error">{aiError}</div>}
        {latestAnalysis?.errorMessage&&<div className="ai-partial-error">部分模型提示：{latestAnalysis.errorMessage}</div>}
        <section className="ai-communication-analysis">
          <article className="ai-communication-summary"><h4>沟通摘要</h4><p>{customerAnalysis.summary?highlightedSummary(customerAnalysis.summary):"点击“重新分析”，系统将结合客户资料、备注和跟进记录生成自然语言沟通摘要。"}</p></article>
          {customerAnalysis.tags.length>0&&<div className="ai-customer-tags"><h4>客户关键标签</h4><div>{customerAnalysis.tags.map((tag)=><span key={tag}>{tag}</span>)}</div></div>}
          {(customerAnalysis.opportunities.length>0||customerAnalysis.nextSteps.length>0)&&<div className="ai-analysis-points">
            {customerAnalysis.opportunities.length>0&&<article><h4>成交机会点</h4><ol>{customerAnalysis.opportunities.map((item)=><li key={item}>{item}</li>)}</ol></article>}
            {customerAnalysis.nextSteps.length>0&&<article><h4>下一步建议</h4><ol>{customerAnalysis.nextSteps.map((item)=><li key={item}>{item}</li>)}</ol></article>}
          </div>}
        </section>
        <details className="ai-model-details"><summary>查看模型明细</summary><div className="ai-provider-controls"><label>分析模式<select value={analysisMode} disabled={analyzing} onChange={(event)=>setAnalysisMode(event.target.value as AIAnalysisMode)}><option value="single">单模型分析</option><option value="auto">自动分析</option><option value="multi">多模型协作</option></select></label>{analysisMode==="single"&&<label>选择模型<select value={selectedProvider} disabled={analyzing} onChange={(event)=>setSelectedProvider(event.target.value as AIProvider)}>{(Object.keys(aiProviderLabels) as AIProvider[]).map((provider)=><option key={provider} value={provider}>{aiProviderLabels[provider]}</option>)}</select></label>}{analysisMode==="multi"&&<div className="ai-collaboration-flow"><span>Qwen 整理沟通</span><i>→</i><span>DeepSeek 判断客户</span><i>→</i><span>Doubao 润色摘要</span></div>}</div>{latestAnalysis&&<div className="ai-analysis-meta"><span>模型：{latestAnalysis.model || latestAnalysis.provider || "DeepSeek"}</span><span>模式：{latestAnalysis.analysisMode || "single"}</span><span>耗时：{latestAnalysis.latencyMs?`${(latestAnalysis.latencyMs/1000).toFixed(1)} 秒`:"历史记录"}</span></div>}{analysisHistory.length>1&&<div className="ai-simple-history">{analysisHistory.slice(1).map((item)=><article key={item.id}><div><strong>{item.provider || "DeepSeek"} · {item.analysisMode || "single"}</strong><span>{item.completedAt}</span></div><p>{parseCustomerAnalysis(item.finalOutput || item.analysisText || item.profile).summary.slice(0,180)}</p></article>)}</div>}</details>
        </section>

        <section className="panel practical-follow-history"><div className="practical-section-head"><div><h3>跟进记录</h3><p>最新记录优先展示</p></div><div><span>{allFollowRecords.length} 条</span><button disabled={!canCreateFollow} onClick={()=>setFollowModalOpen(true)}>新增跟进</button></div></div>{allFollowRecords.length?<div className="practical-follow-list">{allFollowRecords.map((record)=><article key={record.id}><time>{record.time}</time><div><div className="follow-record-title"><strong>{record.user}</strong><span>{record.method || record.action || "其他"}</span>{record.result&&<em>{record.result}</em>}</div><p>{record.note}</p><small>下次跟进：{record.nextFollowAt?formatDetailTime(record.nextFollowAt):"待设置"}</small></div></article>)}</div>:<div className="compact-follow-empty"><strong>暂无跟进记录</strong><span>建议立即联系客户并记录沟通情况。</span><button onClick={()=>setFollowModalOpen(true)}>新增跟进</button></div>}</section>

        <section className="panel practical-support-panel"><div className="practical-section-head"><div><h3>客户备注与资料</h3><p>补充长期背景，完整资料按需展开</p></div><button disabled={!canEditCustomer||noteSaving} onClick={()=>void saveCustomerNote()}>{noteSaving?"保存中…":"保存备注"}</button></div>{noteNotice&&<p className={`note-save-notice${noteFailed?" failed":""}`}>{noteNotice}</p>}<textarea className="practical-note-input" disabled={!canEditCustomer} value={customerNote} onChange={(event)=>setCustomerNote(event.target.value)} placeholder="填写客户背景、家庭情况和注意事项"/>
          <details className="practical-profile-details"><summary>展开更多资料</summary><form onSubmit={saveProfile}><div className="practical-profile-form"><label>姓名<input name="name" defaultValue={current.name}/></label><label>电话<input name="phone" defaultValue={current.phone}/></label><label>微信<input name="wechat" defaultValue={current.wechat}/></label><label>单位<input name="company" defaultValue={current.company}/></label><label>职业<input name="occupation" defaultValue={current.occupation}/></label><label>公积金<input name="providentFund" defaultValue={current.providentFund}/></label><label>月收入<input name="monthlyIncome" type="number" defaultValue={(current.monthlyIncome||"").replace(/[^\d]/g,"")}/></label><label>总负债<input name="totalDebt" type="number" defaultValue={(current.totalDebt||"").replace(/[^\d]/g,"")}/></label><label>网贷金额<input name="onlineLoan" type="number" defaultValue={(current.onlineLoan||"").replace(/[^\d]/g,"")}/></label><label>信用卡金额<input name="creditCardDebt" type="number" defaultValue={(current.creditCardDebt||"").replace(/[^\d]/g,"")}/></label><label>查询次数<input name="inquiryCount" type="number" defaultValue={current.inquiryCount}/></label><label>客户等级<select name="level" defaultValue={current.level}><option>S</option><option>A</option><option>B</option></select></label></div><div className="compact-tags">{tags.map((tag)=><button type="button" disabled={!canEditCustomer} className={current.tags?.includes(tag)?"active":""} key={tag} onClick={()=>toggleTag(tag)}>{tag}</button>)}</div><button className="profile-save-button" disabled={!canEditCustomer} type="submit">保存完整资料</button></form></details>
          <details className="practical-flow-details"><summary>客户流转日志（{customerTransferLogs.length}）</summary><div className="unified-timeline">{customerTransferLogs.slice(0,10).map((record)=><article key={record.id}><i/><div><strong>{record.action}</strong><p>{record.operator} · {record.reason || "客户流转操作"}</p></div><time>{record.time}</time></article>)}</div></details>
        </section>
      </main>

      <aside className={`panel practical-action-rail${isOwnerUnfollowed?" urgent":""}`}><section><h3>下一步跟进</h3><p>{isOwnerUnfollowed?"当前负责人尚未开始跟进":"设置计划，避免客户遗漏"}</p><div className="rail-current-plan"><span>当前计划</span><strong>{current.nextFollowAt?formatDetailTime(current.nextFollowAt):"待设置"}</strong></div><label>设置下次跟进时间<input disabled={!canCreateFollow} type="datetime-local" value={followNextAt} onChange={(event)=>setFollowNextAt(event.target.value)}/></label><button className="rail-primary" disabled={!canCreateFollow} onClick={()=>setFollowModalOpen(true)}>{isOwnerUnfollowed?"立即跟进":"新增跟进"}</button></section><section className="rail-actions"><h3>常用操作</h3>{canTransfer&&<><button disabled={current.pool==="important"||transferring} onClick={()=>openTransfer("important")}>标记重要</button><button disabled={transferring} onClick={()=>openTransfer("openSea")}>转入公海</button><button disabled={transferring} onClick={openOwnerChange}>分配客户</button></>}<details><summary>更多操作</summary><label>客户状态<select value={stageTarget || current.stage} disabled={!canEditCustomer} onChange={(event)=>setStageTarget(event.target.value)}>{lifecycleStages.map((stage)=><option key={stage}>{stage}</option>)}</select></label><button disabled={!canEditCustomer||!stageTarget||stageTarget===current.stage} onClick={changeStage}>更新客户状态</button>{canTransfer&&<button disabled={transferring} onClick={()=>openTransfer("reassign")}>转入再分配池</button>}{canTransfer&&user?.roleId==="admin"&&<button disabled={transferring} onClick={()=>openTransfer("publicPool")}>转入公共池</button>}</details></section></aside>
    </div>
    <style jsx global>{`
      .practical-detail-header{padding:13px 16px;margin-bottom:9px}.practical-detail-header h2{font-size:19px;margin:5px 0}.practical-detail-header h2 b,.practical-detail-header h2 em{font-size:9px;padding:4px 7px}.practical-detail-header .primary-action{border-color:#2563eb;background:#2563eb;color:#fff;font-weight:700}.practical-owner-alert{display:flex;align-items:center;gap:9px;margin-bottom:9px;padding:9px 12px;border:1px solid #fecaca;border-radius:8px;background:#fff7f7;color:#dc2626}.practical-owner-alert strong{font-size:11px}.practical-owner-alert span{flex:1;color:#b45353;font-size:9px}.practical-owner-alert button{border:0;border-radius:6px;background:#dc2626;color:#fff;padding:6px 10px;font-size:9px}.customer-core-strip{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));margin-bottom:10px;border:1px solid #e4e9f1;border-radius:9px;background:#fff;overflow:hidden}.customer-core-strip>div{min-width:0;padding:10px 11px;border-right:1px solid #edf1f6}.customer-core-strip>div:last-child{border-right:0}.customer-core-strip span,.customer-core-strip strong{display:block}.customer-core-strip span{margin-bottom:5px;color:#98a2b3;font-size:8px}.customer-core-strip strong{color:#344056;font-size:10px;overflow-wrap:anywhere}.customer-core-strip small{display:block;margin-top:3px;font-size:10px}.customer-core-strip em{display:inline-flex;border-radius:999px;background:#eff6ff;color:#2563eb;padding:4px 7px;font-size:9px;font-style:normal}.danger-text{color:#dc2626!important}.practical-detail-layout{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:10px;align-items:start}.practical-detail-main{display:grid;gap:10px;min-width:0}.practical-detail-layout .panel{border-radius:9px;padding:14px}.practical-ai-analysis{border-color:#bfdbfe!important;box-shadow:0 4px 14px rgba(37,99,235,.06)}.practical-ai-analysis .ai-simple-head h3{font-size:16px}.practical-ai-analysis .ai-simple-head p{font-size:9px}.practical-ai-analysis .ai-communication-analysis h4{font-size:11px}.practical-ai-analysis .ai-communication-summary p{font-size:11px;line-height:1.8}.practical-ai-analysis .ai-customer-tags span{font-size:8px;padding:5px 8px}.practical-ai-analysis .ai-analysis-points li{font-size:9px;line-height:1.65}.ai-model-details{margin-top:8px;padding-top:8px;border-top:1px solid #edf1f6}.ai-model-details>summary,.practical-profile-details>summary,.practical-flow-details>summary{cursor:pointer;color:#2563eb;font-size:9px;font-weight:600}.practical-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid #edf1f6}.practical-section-head h3{margin:0 0 3px;font-size:13px}.practical-section-head p{margin:0;color:#98a2b3;font-size:8px}.practical-section-head>div:last-child{display:flex;align-items:center;gap:7px}.practical-section-head span{color:#98a2b3;font-size:9px}.practical-section-head button{border:1px solid #bfdbfe;border-radius:6px;background:#eff6ff;color:#2563eb;padding:6px 9px;font-size:9px}.practical-follow-list article{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;padding:12px 2px;border-bottom:1px solid #edf1f6}.practical-follow-list article>time{color:#98a2b3;font-size:9px}.follow-record-title{display:flex;align-items:center;gap:6px}.follow-record-title strong{font-size:10px}.follow-record-title span,.follow-record-title em{border-radius:999px;background:#eff6ff;color:#2563eb;padding:3px 6px;font-size:8px;font-style:normal}.follow-record-title em{background:#f3f4f6;color:#667085}.practical-follow-list p{margin:6px 0;color:#526174;font-size:10px;line-height:1.65}.practical-follow-list small{color:#8b95a7;font-size:8px}.compact-follow-empty{display:flex;align-items:center;gap:8px;padding:14px 2px}.compact-follow-empty strong{font-size:10px}.compact-follow-empty span{flex:1;color:#98a2b3;font-size:9px}.compact-follow-empty button{border:0;border-radius:6px;background:#2563eb;color:#fff;padding:6px 9px;font-size:9px}.practical-note-input{width:100%;height:68px;margin-top:10px;border:1px solid #e1e7ef;border-radius:7px;background:#fbfcfe;padding:8px;color:#344056;font:inherit;font-size:10px;line-height:1.6;resize:vertical}.practical-profile-details,.practical-flow-details{margin-top:10px;padding-top:9px;border-top:1px solid #edf1f6}.practical-profile-form{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.practical-profile-form label{color:#667085;font-size:8px}.practical-profile-form input,.practical-profile-form select{display:block;width:100%;height:30px;margin-top:4px;border:1px solid #e1e7ef;border-radius:5px;background:#fbfcfe;padding:0 6px;color:#344056;font-size:9px}.profile-save-button{margin-top:8px;border:0;border-radius:6px;background:#2563eb;color:#fff;padding:7px 10px;font-size:9px}.practical-action-rail{position:sticky;top:100px;padding:14px!important}.practical-action-rail.urgent{border-color:#fecaca;background:#fffafa}.practical-action-rail section+section{margin-top:14px;padding-top:14px;border-top:1px solid #edf1f6}.practical-action-rail h3{margin:0 0 4px;font-size:12px}.practical-action-rail p{margin:0;color:#98a2b3;font-size:8px;line-height:1.5}.rail-current-plan{margin:10px 0;padding:9px;border-radius:7px;background:#f7f9fc}.rail-current-plan span,.rail-current-plan strong{display:block}.rail-current-plan span{color:#98a2b3;font-size:8px}.rail-current-plan strong{margin-top:4px;font-size:9px}.practical-action-rail label{display:block;color:#667085;font-size:8px}.practical-action-rail input,.practical-action-rail select{display:block;width:100%;height:32px;margin-top:5px;border:1px solid #dfe5ee;border-radius:6px;background:#fff;padding:0 7px;color:#344056;font-size:9px}.rail-primary{width:100%;margin-top:8px;border:0;border-radius:6px;background:#2563eb;color:#fff;padding:8px;font-size:9px;font-weight:700}.rail-actions>button,.rail-actions details button{width:100%;margin-top:6px;border:1px solid #dfe5ee;border-radius:6px;background:#fff;color:#526174;padding:7px;font-size:9px;text-align:left}.rail-actions details{margin-top:9px}.rail-actions summary{cursor:pointer;color:#2563eb;font-size:9px}.rail-actions details label{margin-top:8px}.follow-entry-modal{width:min(620px,100%)}.follow-entry-modal textarea{width:100%;height:110px;margin-top:12px;border:1px solid #dfe5ee;border-radius:7px;padding:10px;font:inherit;font-size:10px;line-height:1.6;resize:vertical}.follow-entry-modal .detail-quick-actions{padding-bottom:0;border-bottom:0}.follow-modal-next{display:block;margin-top:12px;color:#667085;font-size:9px}.follow-modal-next input{display:block;width:100%;height:35px;margin-top:5px;border:1px solid #dfe5ee;border-radius:7px;padding:0 8px;font-size:10px}@media(max-width:1050px){.customer-core-strip{grid-template-columns:repeat(4,1fr)}.customer-core-strip>div:nth-child(4){border-right:0}.practical-detail-layout{grid-template-columns:1fr}.practical-action-rail{position:static}}@media(max-width:680px){.customer-core-strip{grid-template-columns:repeat(2,1fr)}.customer-core-strip>div:nth-child(even){border-right:0}.practical-profile-form{grid-template-columns:1fr 1fr}.practical-follow-list article{grid-template-columns:1fr;gap:5px}.practical-owner-alert{align-items:flex-start;flex-wrap:wrap}}
    `}</style>
    {followModalOpen&&<div className="modal-backdrop" onClick={()=>setFollowModalOpen(false)}><div className="modal follow-entry-modal" onClick={(event)=>event.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">客户跟进</span><h2>新增跟进记录</h2></div><button type="button" onClick={()=>setFollowModalOpen(false)}><Icon name="close" size={16}/></button></div><textarea disabled={!canCreateFollow} value={followNote} onChange={(event)=>setFollowNote(event.target.value)} placeholder="请填写具体客户情况，不能只写“已跟进”"/><div className="detail-quick-actions">{quickActions.map((action)=><button disabled={!canCreateFollow} key={action} onClick={()=>selectQuickAction(action)}>{action}</button>)}</div><label className="follow-modal-next">下次跟进时间<input disabled={!canCreateFollow} type="datetime-local" value={followNextAt} onChange={(event)=>setFollowNextAt(event.target.value)}/></label><div className="modal-actions"><button type="button" onClick={()=>setFollowModalOpen(false)}>取消</button><button className="primary" disabled={!canCreateFollow||!followNote.trim()} onClick={submitFollow}>提交跟进</button></div></div></div>}
    {modal&&<div className="modal-backdrop" onClick={()=>{if(!transferring)setModal(null)}}><form className="modal flow-modal" onSubmit={submitTransfer} onClick={(event)=>event.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">{modal==="transfer"?"客户流转":"负责人管理"}</span><h2>{modal==="transfer"?"转移客户":"更换负责人"}</h2></div><button disabled={transferring} type="button" onClick={()=>setModal(null)}><Icon name="close" size={16}/></button></div>{modal==="transfer"&&<label>目标状态<select disabled={transferring} value={transferTarget} onChange={(event)=>setTransferTarget(event.target.value as TransferTarget)}><option value="important">转为重要客户</option><option value="reassign">转入再分配池</option><option value="openSea">转入公海</option>{user?.roleId==="admin"&&<option value="publicPool">转入公共池</option>}<option value="assign">指定销售</option></select></label>}{(modal==="owner"||transferTarget==="assign"||(transferTarget==="important"&&current.owner==="未分配"))&&<label>指定销售<select disabled={transferring} required value={selectedOwner} onChange={(event)=>setSelectedOwner(event.target.value)}>{assignees.map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username}</option>)}</select></label>}{modal==="transfer"&&transferTarget==="important"&&<label>下次跟进时间<input disabled={transferring} required type="datetime-local" value={nextFollowAt} onChange={(event)=>setNextFollowAt(event.target.value)}/></label>}<label>操作原因<input disabled={transferring} value={transferReason} onChange={(event)=>setTransferReason(event.target.value)} placeholder="请输入本次调整原因"/></label>{transferError&&<div className="login-error">{transferError}</div>}<div className="modal-actions"><button disabled={transferring} type="button" onClick={()=>setModal(null)}>取消</button><button disabled={transferring} className="primary" type="submit">{transferring?"正在转移...":"确认操作"}</button></div></form></div>}
  </>;
}

function quickNote(action: string) {
  const notes: Record<string,string> = {
    "电话未接通":"今日致电客户未接通，稍后再次联系。","暂时不需要":"客户反馈暂时没有贷款需求，后续定期回访。","在忙晚点联系":"客户当前不方便沟通，已约定稍后联系。",
    "无人接":"多次拨打无人接听。","黑名单":"客户风险较高，已加入黑名单。","空号":"客户电话为空号，需核实联系方式。","外地":"客户目前在外地，待确认办理条件。",
    "停机":"客户电话已停机。","关机":"客户电话处于关机状态。","风险客户":"客户存在高负债或征信查询风险，需重点审查。","已签约":"客户已完成签约，准备银行进件。",
  };
  return notes[action] || action;
}
