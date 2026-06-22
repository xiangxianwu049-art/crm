"use client";

import Link from "next/link";
import { useState } from "react";
import type { ImportConfirmResponse, ImportField, ImportMapping, ImportPreviewResponse } from "@/lib/customer-import-types";
import { importFields } from "@/lib/customer-import-types";

const fieldLabels: Record<ImportField, string> = {
  name: "客户姓名",
  phone: "手机号（必填）",
  owner: "负责人",
  source: "客户来源",
  amount: "申请金额",
  note: "备注",
  createdAt: "创建时间",
  product: "产品",
};

function message(error: unknown) {
  return error instanceof Error ? error.message : "操作失败，请稍后重试";
}

export default function CustomerImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState(1);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [result, setResult] = useState<ImportConfirmResponse | null>(null);
  const [targetPool, setTargetPool] = useState<"publicPool" | "openSea">("publicPool");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function requestPreview(nextMapping?: ImportMapping) {
    if (!file) return setError("请选择 Excel 或 CSV 文件");
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      if (nextMapping) form.set("mapping", JSON.stringify(nextMapping));
      const response = await fetch("/api/import/customers/preview", { method: "POST", body: form });
      const data = await response.json() as ImportPreviewResponse & { message?: string };
      if (!response.ok) throw new Error(data.message || "解析文件失败");
      setPreview(data);
      setMapping(data.mapping);
      setStep(nextMapping ? 3 : 2);
    } catch (requestError) {
      setError(message(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!preview || !mapping) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/import/customers/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filename: preview.filename, headers: preview.headers, mapping, rows: preview.rows, targetPool }),
      });
      const data = await response.json() as ImportConfirmResponse & { message?: string };
      if (!response.ok) throw new Error(data.message || "确认导入失败");
      setResult(data);
      setStep(4);
    } catch (requestError) {
      setError(message(requestError));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setMapping(null);
    setResult(null);
    setError("");
    setStep(1);
  }

  const rows = preview?.rows || [];
  return <>
    <div className="page-heading">
      <div><span className="eyebrow">客户数据管理</span><h2>导入客户</h2><p>通过 Excel 或 CSV 批量导入，重复与错误数据不会写入。</p></div>
      <a className="secondary-button" href="/api/import/customers/template">下载导入模板</a>
    </div>
    <div className="import-steps">{["上传文件", "字段映射", "预览检查", "确认导入"].map((label, index) => <span className={step >= index + 1 ? "active" : ""} key={label}>{index + 1}. {label}</span>)}</div>
    {error && <div className="login-error import-error">{error}</div>}

    {step === 1 && <section className="panel import-panel">
      <h3>上传 Excel / CSV 文件</h3><p>支持 .xlsx、.xls、.csv，单次最多 2000 条，文件不超过 10MB。</p>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={(event) => setFile(event.target.files?.[0] || null)} />
      {file && <small>已选择：{file.name}</small>}
      <button className="primary" disabled={!file || busy} onClick={() => void requestPreview()}>{busy ? "正在解析..." : "下一步：识别字段"}</button>
    </section>}

    {step === 2 && preview && mapping && <section className="panel import-panel">
      <h3>字段识别 / 字段映射</h3><p>系统已自动识别常见中文表头。请确认手机号字段，其他字段可留空并使用默认值。</p>
      <div className="import-mapping">{importFields.map((field) => <label key={field}>{fieldLabels[field]}<select value={mapping[field]} onChange={(event) => setMapping({ ...mapping, [field]: event.target.value })}><option value="">不导入 / 使用默认值</option>{preview.headers.map((header) => <option value={header} key={header}>{header}</option>)}</select></label>)}</div>
      <div className="import-actions"><button onClick={() => setStep(1)}>上一步</button><button className="primary" disabled={!mapping.phone || busy} onClick={() => void requestPreview(mapping)}>{busy ? "正在检查..." : "下一步：预览检查"}</button></div>
    </section>}

    {step === 3 && preview && <section className="panel import-panel">
      <h3>数据预览和错误检查</h3>
      <div className="import-target-panel"><label>未分配客户导入到<select value={targetPool} onChange={(event)=>setTargetPool(event.target.value as "publicPool" | "openSea")}><option value="publicPool">公共池客户</option><option value="openSea">公海客户</option></select></label><p>表格里指定了有效负责人，或命中自动分配规则，会进入负责人名下；其余未分配客户，将进入这里选择的客户池。</p></div>
      <div className="import-summary"><article><span>总行数</span><strong>{preview.summary.totalCount}</strong></article><article><span>可导入</span><strong>{preview.summary.readyCount}</strong></article><article><span>重复</span><strong>{preview.summary.duplicateCount}</strong></article><article><span>错误</span><strong>{preview.summary.errorCount}</strong></article><article><span>跳过</span><strong>{preview.summary.skippedCount}</strong></article></div>
      <div className="table-wrap"><table><thead><tr><th>行号</th><th>状态</th><th>客户姓名</th><th>手机号</th><th>负责人</th><th>来源</th><th>金额</th><th>错误 / 提示</th></tr></thead><tbody>{rows.slice(0, 200).map((row) => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td><span className={`import-status ${row.status}`}>{row.status === "ready" ? "可导入" : row.status === "duplicate" ? "重复" : "错误"}</span></td><td>{row.customer.name}</td><td>{row.customer.phone}</td><td>{row.customer.owner || row.customer.ownerInput || "未分配"}</td><td>{row.customer.source}</td><td>{row.customer.requestedAmount.toLocaleString("zh-CN")}</td><td className="import-reason">{[...row.errors, ...row.warnings, row.duplicate ? `重复：${row.duplicate.name} / ${row.duplicate.owner} / ${row.duplicate.stage} / ${row.duplicate.pool}` : ""].filter(Boolean).join("；") || "-"}</td></tr>)}</tbody></table></div>
      {rows.length > 200 && <p className="import-limit">页面仅展示前 200 行，确认时会处理全部 {rows.length} 行。</p>}
      <div className="import-actions"><button onClick={() => setStep(2)}>返回修改映射</button><button className="primary" disabled={!preview.summary.readyCount || busy} onClick={() => void confirmImport()}>{busy ? "正在导入..." : `确认导入 ${preview.summary.readyCount} 条`}</button></div>
    </section>}

    {step === 4 && result && <section className="panel import-panel">
      <h3>导入完成</h3><p>重复和错误数据已自动跳过，没有覆盖原客户。</p>
      <div className="import-summary"><article><span>总行数</span><strong>{result.totalCount}</strong></article><article><span>成功导入</span><strong>{result.successCount}</strong></article><article><span>重复</span><strong>{result.duplicateCount}</strong></article><article><span>错误</span><strong>{result.errorCount}</strong></article><article><span>跳过</span><strong>{result.skippedCount}</strong></article></div>
      <div className="import-actions"><Link className="primary" href={targetPool==="openSea"?"/open-sea-customers":"/public-pool"}>查看导入客户</Link><button onClick={reset}>继续导入</button></div>
    </section>}
  </>;
}
