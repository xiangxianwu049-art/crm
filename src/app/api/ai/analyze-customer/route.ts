import { analyzeCustomerWithProviders } from "@/lib/ai/customer-analysis";
import { promptVersion } from "@/lib/ai/prompts";
import { sanitizeCustomerForAI } from "@/lib/ai/sanitize";
import type { AIAnalysisMode, AIAnalysisType, AIAnalyzeRequest, AIAnalyzeResult, AIProvider } from "@/lib/ai/types";
import type { AiSalesAnalysis } from "@/lib/ai-sales-assistant";
import { getCrmSessionUser } from "@/lib/crm-session";
import { getDirectReportUsernames } from "@/lib/organization-server";
import { getSupabaseAdminClient } from "@/lib/supabase/server-client";
import type { CustomerRow, Database, Json } from "@/lib/supabase/database.types";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCrmSessionUser>>>;
type AiAnalysisRow = Database["public"]["Tables"]["ai_analysis"]["Row"];

function ownsCustomer(owner: string | null, user: SessionUser) {
  return Boolean(owner && [user.username, user.display_name].includes(owner));
}

async function canAnalyzeCustomer(customer: Pick<CustomerRow, "owner">, user: SessionUser) {
  if (user.role_id === "admin" || user.role_id === "boss") return true;
  if (ownsCustomer(customer.owner, user)) return true;
  if (user.role_id !== "manager" || !customer.owner) return false;
  const reports = await getDirectReportUsernames(getSupabaseAdminClient(), user.username, user.team_name);
  return reports.has(customer.owner);
}

function toApiAnalysis(row: AiAnalysisRow): AiSalesAnalysis {
  const fallbackText = row.profile || row.sales_script || row.next_action || "暂无分析内容";
  const finalOutput = row.final_output || row.output_text || row.analysis_text || fallbackText;
  return {
    id: row.id,
    completedAt: new Date(row.completed_at).toLocaleString("zh-CN", { hour12: false }),
    analysisText: finalOutput,
    probability: row.probability ?? 0,
    priority: row.customer_grade || "B",
    risk: row.risk_level || "中风险",
    profile: row.profile || finalOutput.slice(0, 300),
    recommendedProduct: row.recommended_product || "",
    nextAction: row.next_action || finalOutput.slice(0, 300),
    script: row.sales_script || finalOutput.slice(0, 300),
    customerProfile: row.customer_profile || row.profile || "",
    corePain: row.core_pain || "",
    dealOpportunity: row.deal_opportunity || "",
    mainObjection: row.main_objection || "",
    trustBreakthrough: row.trust_breakthrough || "",
    recommendedSolution: row.recommended_solution || row.recommended_product || "",
    phoneScript: row.phone_script || row.sales_script || "",
    wechatScript: row.wechat_script || "",
    managerAlert: row.manager_alert || "",
    riskWarning: row.risk_warning || "",
    provider: row.provider || "deepseek",
    model: row.model || "deepseek-chat",
    analysisMode: row.analysis_mode || "single",
    analysisType: row.analysis_type || "customer_analysis",
    promptVersion: row.prompt_version || "legacy-deepseek",
    qwenOutput: row.qwen_output || "",
    deepseekOutput: row.deepseek_output || "",
    doubaoOutput: row.doubao_output || "",
    finalOutput,
    latencyMs: row.latency_ms || 0,
    tokensInput: row.tokens_input || 0,
    tokensOutput: row.tokens_output || 0,
    status: row.status || "success",
    errorMessage: row.error_message || "",
    createdBy: row.created_by || "",
  };
}

function normalizeOptions(body: AIAnalyzeRequest) {
  const modes: AIAnalysisMode[] = ["single", "auto", "multi"];
  const providers: AIProvider[] = ["deepseek", "qwen", "doubao", "openai"];
  const types: AIAnalysisType[] = ["customer_analysis", "sales_script", "supervisor_advice"];
  const analysisMode = modes.includes(body.analysisMode as AIAnalysisMode) ? body.analysisMode as AIAnalysisMode : "auto";
  const provider = providers.includes(body.provider as AIProvider) ? body.provider as AIProvider : "deepseek";
  const analysisType = types.includes(body.analysisType as AIAnalysisType) ? body.analysisType as AIAnalysisType : "customer_analysis";
  return { analysisMode, provider, analysisType };
}

function legacyInsert(customer: CustomerRow, inputSnapshot: Json, id: string, finalOutput: string) {
  const excerpt = finalOutput.slice(0, 300);
  return {
    id,
    customer_id: customer.id,
    customer_name: customer.name,
    analysis_text: finalOutput,
    probability: 0,
    customer_grade: "B" as const,
    risk_level: "中风险" as const,
    profile: excerpt,
    recommended_product: "",
    next_action: excerpt,
    sales_script: excerpt,
    input_snapshot: inputSnapshot,
  };
}

async function saveAnalysis(customer: CustomerRow, inputSnapshot: Json, user: SessionUser, result: AIAnalyzeResult) {
  const supabase = getSupabaseAdminClient();
  const id = `${customer.id}-${crypto.randomUUID()}`;
  const base = legacyInsert(customer, inputSnapshot, id, result.result.final);
  const expanded: Database["public"]["Tables"]["ai_analysis"]["Insert"] = {
    ...base,
    provider: result.provider,
    model: result.model,
    analysis_mode: result.analysisMode,
    analysis_type: result.analysisType,
    prompt_version: promptVersion,
    input_summary: JSON.stringify(inputSnapshot),
    qwen_output: result.result.qwen || null,
    deepseek_output: result.result.deepseek || null,
    doubao_output: result.result.doubao || null,
    final_output: result.result.final,
    output_text: result.result.final,
    latency_ms: result.latencyMs,
    tokens_input: result.tokensInput,
    tokens_output: result.tokensOutput,
    status: result.status,
    error_message: Object.keys(result.errors).length ? JSON.stringify(result.errors) : null,
    created_by: user.username,
  };
  const { error } = await supabase.from("ai_analysis").insert(expanded);
  if (!error) return id;
  const schemaNotReady = ["PGRST204", "42703"].includes(error.code || "") || /column|schema cache/i.test(error.message);
  if (!schemaNotReady) throw new Error(error.message);
  const { error: legacyError } = await supabase.from("ai_analysis").insert(base);
  if (legacyError) throw new Error(legacyError.message);
  return id;
}

async function saveFailure(customer: CustomerRow, inputSnapshot: Json, user: SessionUser, options: ReturnType<typeof normalizeOptions>, message: string) {
  const supabase = getSupabaseAdminClient();
  const row: Database["public"]["Tables"]["ai_analysis"]["Insert"] = {
    ...legacyInsert(customer, inputSnapshot, `${customer.id}-${crypto.randomUUID()}`, "AI分析失败，请稍后重试"),
    analysis_text: null,
    provider: options.analysisMode === "multi" ? "multi" : options.provider,
    model: "",
    analysis_mode: options.analysisMode,
    analysis_type: options.analysisType,
    prompt_version: promptVersion,
    input_summary: JSON.stringify(inputSnapshot),
    status: "failed",
    error_message: message,
    created_by: user.username,
  };
  const { error } = await supabase.from("ai_analysis").insert(row);
  if (error && !["PGRST204", "42703"].includes(error.code || "")) console.error("[AI analysis record]", error.message);
}

export async function GET(request: Request) {
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ message: "未登录" }, { status: 401 });
    const customerId = new URL(request.url).searchParams.get("customerId");
    if (!customerId) return Response.json({ message: "缺少 customerId" }, { status: 400 });
    const supabase = getSupabaseAdminClient();
    const { data: customer, error: customerError } = await supabase.from("customers").select("owner").eq("id", customerId).maybeSingle();
    if (customerError) return Response.json({ message: customerError.message }, { status: 400 });
    if (!customer) return Response.json({ message: "客户不存在" }, { status: 404 });
    if (!await canAnalyzeCustomer(customer, user)) return Response.json({ message: "无权查看该客户 AI 分析" }, { status: 403 });
    const { data, error } = await supabase.from("ai_analysis").select("*").eq("customer_id", customerId).order("completed_at", { ascending: false }).limit(5);
    if (error) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ analyses: data.map(toApiAnalysis) });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "读取 AI 分析失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let failureContext: { customer: CustomerRow; inputSnapshot: Json; user: SessionUser; options: ReturnType<typeof normalizeOptions> } | null = null;
  try {
    const user = await getCrmSessionUser();
    if (!user) return Response.json({ success: false, error: "未登录", provider: "unknown" }, { status: 401 });
    const body = await request.json() as AIAnalyzeRequest;
    if (!body.customerId) return Response.json({ success: false, error: "缺少 customerId", provider: body.provider || "auto" }, { status: 400 });
    const options = normalizeOptions(body);
    const supabase = getSupabaseAdminClient();
    const { data: customer, error: customerError } = await supabase.from("customers").select("*").eq("id", body.customerId).maybeSingle();
    if (customerError) return Response.json({ success: false, error: customerError.message, provider: body.provider || "auto" }, { status: 400 });
    if (!customer) return Response.json({ success: false, error: "客户不存在", provider: body.provider || "auto" }, { status: 404 });
    if (!await canAnalyzeCustomer(customer, user)) return Response.json({ success: false, error: "无权分析该客户", provider: body.provider || "auto" }, { status: 403 });

    const [{ data: followRecords, error: followError }, { data: customerNote, error: noteError }] = await Promise.all([
      supabase.from("follow_records").select("action,note,method,result,content,created_at").eq("customer_id", body.customerId).order("created_at", { ascending: false }).limit(20),
      supabase.from("customer_notes").select("content,updated_at").eq("customer_id", body.customerId).maybeSingle(),
    ]);
    if (followError) return Response.json({ success: false, error: followError.message, provider: body.provider || "auto" }, { status: 400 });
    const noteTableMissing = noteError?.code === "PGRST205" || noteError?.code === "42P01";
    if (noteError && !noteTableMissing) return Response.json({ success: false, error: noteError.message, provider: body.provider || "auto" }, { status: 400 });

    const sanitized = sanitizeCustomerForAI(customer, followRecords || [], customerNote?.content || "");
    failureContext = { customer, inputSnapshot: sanitized.inputSnapshot, user, options };
    const result = await analyzeCustomerWithProviders(sanitized, options);
    const analysisId = await saveAnalysis(customer, sanitized.inputSnapshot, user, result);
    const analysis = toApiAnalysis({
      ...legacyInsert(customer, sanitized.inputSnapshot, analysisId, result.result.final),
      completed_at: new Date().toISOString(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      provider: result.provider, model: result.model, analysis_mode: result.analysisMode, analysis_type: result.analysisType,
      prompt_version: promptVersion, input_summary: sanitized.inputSummary, qwen_output: result.result.qwen || null,
      deepseek_output: result.result.deepseek || null, doubao_output: result.result.doubao || null,
      final_output: result.result.final, output_text: result.result.final, latency_ms: result.latencyMs,
      tokens_input: result.tokensInput, tokens_output: result.tokensOutput, status: result.status,
      error_message: Object.keys(result.errors).length ? JSON.stringify(result.errors) : null, created_by: user.username,
      customer_profile: null, core_pain: null, deal_opportunity: null, main_objection: null, trust_breakthrough: null,
      recommended_solution: null, phone_script: null, wechat_script: null, manager_alert: null, risk_warning: null,
    });
    return Response.json({ success: true, provider: result.provider, model: result.model, analysisMode: result.analysisMode, result: result.result, latencyMs: result.latencyMs, analysisId, status: result.status, errors: result.errors, analysis });
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI分析失败，请稍后重试";
    if (failureContext) await saveFailure(failureContext.customer, failureContext.inputSnapshot, failureContext.user, failureContext.options, message).catch(() => undefined);
    console.error("[AI analysis]", message);
    return Response.json({ success: false, error: message, message, provider: failureContext?.options.provider || "unknown" }, { status: 502 });
  }
}

