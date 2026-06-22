import { callAIProvider } from "./client";
import { buildProviderMessages } from "./prompts";
import { getAIProviderConfig } from "./providers";
import type { AIAnalysisMode, AIAnalysisType, AIAnalyzeResult, AIProvider, CustomerAIInput, CustomerCommunicationAnalysis } from "./types";

function section(text: string | undefined, title: string) {
  if (!text) return "生成失败，可稍后重试。";
  const marker = `【${title}】`;
  const start = text.indexOf(marker);
  if (start < 0) return text.trim();
  const contentStart = start + marker.length;
  const next = text.indexOf("【", contentStart);
  return text.slice(contentStart, next < 0 ? text.length : next).trim() || "资料不足。";
}

function cleanJsonText(text: string) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  return start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
}

function compactText(value: unknown, limit: number) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function parseCustomerAnalysis(text?: string): CustomerCommunicationAnalysis | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(cleanJsonText(text)) as { customerAnalysis?: Partial<CustomerCommunicationAnalysis> };
    if (!parsed.customerAnalysis?.summary) return null;
    return {
      summary: compactText(parsed.customerAnalysis.summary, 420),
      tags: Array.isArray(parsed.customerAnalysis.tags) ? parsed.customerAnalysis.tags.map((item) => compactText(item, 12)).filter(Boolean).slice(0, 6) : [],
      opportunities: Array.isArray(parsed.customerAnalysis.opportunities) ? parsed.customerAnalysis.opportunities.map((item) => compactText(item, 60)).filter(Boolean).slice(0, 3) : [],
      nextSteps: Array.isArray(parsed.customerAnalysis.nextSteps) ? parsed.customerAnalysis.nextSteps.map((item) => compactText(item, 60)).filter(Boolean).slice(0, 3) : [],
    };
  } catch {
    return null;
  }
}

function asFinalJson(analysis: CustomerCommunicationAnalysis) {
  return JSON.stringify({ customerAnalysis: {
    summary: compactText(analysis.summary, 420),
    tags: analysis.tags.map((item) => compactText(item, 12)).filter(Boolean).slice(0, 6),
    opportunities: analysis.opportunities.map((item) => compactText(item, 60)).filter(Boolean).slice(0, 3),
    nextSteps: analysis.nextSteps.map((item) => compactText(item, 60)).filter(Boolean).slice(0, 3),
  } });
}

function fallbackCustomerAnalysis(provider: AIProvider, content: string): CustomerCommunicationAnalysis {
  if (provider === "qwen") return {
    summary: section(content, "沟通摘要") || section(content, "客户画像"),
    tags: [section(content, "客户当前阶段"), section(content, "客户抗拒点")].filter(Boolean).slice(0, 4),
    opportunities: [section(content, "核心需求")].filter(Boolean),
    nextSteps: [section(content, "资料缺口")].filter(Boolean),
  };
  if (provider === "deepseek") return {
    summary: `${section(content, "策略判断")} 客户当前主要[[pain:${section(content, "最大卡点")}]]，核心[[need:${section(content, "客户需求")}]]。建议[[next:${section(content, "下一步建议")}]]。`,
    tags: [section(content, "最大卡点"), section(content, "风险点")].filter(Boolean).slice(0, 4),
    opportunities: [section(content, "成交机会点")].filter(Boolean),
    nextSteps: [section(content, "下一步建议")].filter(Boolean),
  };
  return { summary: content.trim(), tags: [], opportunities: [], nextSteps: [] };
}

function normalizeProviderResult(provider: AIProvider, content: string) {
  return asFinalJson(parseCustomerAnalysis(content) || fallbackCustomerAnalysis(provider, content));
}

function mergeMultiModelResult(outputs: { qwen?: string; deepseek?: string; doubao?: string }, errors: Partial<Record<AIProvider, string>>) {
  const polished = parseCustomerAnalysis(outputs.doubao);
  if (polished) return asFinalJson(polished);
  const summary = [section(outputs.qwen, "沟通摘要"), section(outputs.deepseek, "策略判断")].filter(Boolean).join(" ");
  const analysis: CustomerCommunicationAnalysis = {
    summary: `${summary} 客户当前主要[[pain:${section(outputs.deepseek, "最大卡点")}]]，核心[[need:${section(outputs.deepseek, "客户需求")}]]。建议[[next:${section(outputs.deepseek, "下一步建议")}]]。`,
    tags: [section(outputs.qwen, "客户当前阶段"), section(outputs.qwen, "客户抗拒点"), section(outputs.deepseek, "风险点")].filter(Boolean).slice(0, 6),
    opportunities: [section(outputs.deepseek, "成交机会点")].filter(Boolean).slice(0, 3),
    nextSteps: [section(outputs.deepseek, "下一步建议"), section(outputs.qwen, "资料缺口")].filter(Boolean).slice(0, 3),
  };
  if (Object.keys(errors).length) analysis.tags.push("部分模型暂不可用");
  return asFinalJson(analysis);
}

async function analyzeOne(input: CustomerAIInput, provider: AIProvider, analysisType: AIAnalysisType, context = "") {
  return callAIProvider({ provider, messages: buildProviderMessages(input, provider, analysisType, context), timeoutMs: 60_000 });
}

export async function singleAnalyze(input: CustomerAIInput, provider: AIProvider, analysisType: AIAnalysisType): Promise<AIAnalyzeResult> {
  const output = await analyzeOne(input, provider, analysisType);
  return {
    provider,
    model: output.model,
    analysisMode: "single",
    analysisType,
    result: { [provider]: output.content, final: normalizeProviderResult(provider, output.content) },
    latencyMs: output.latencyMs,
    tokensInput: output.tokensInput,
    tokensOutput: output.tokensOutput,
    status: "success",
    errors: {},
    usedProviders: [provider],
  };
}

export async function autoAnalyze(input: CustomerAIInput, analysisType: AIAnalysisType): Promise<AIAnalyzeResult> {
  const errors: Partial<Record<AIProvider, string>> = {};
  for (const provider of ["deepseek", "qwen", "doubao"] as AIProvider[]) {
    if (!getAIProviderConfig(provider).enabled) continue;
    try {
      const result = await singleAnalyze(input, provider, analysisType);
      return { ...result, provider: "auto", analysisMode: "auto", errors };
    } catch (error) {
      errors[provider] = error instanceof Error ? error.message : `${provider} 调用失败`;
    }
  }
  const configured = (["deepseek", "qwen", "doubao"] as AIProvider[]).some((provider) => getAIProviderConfig(provider).enabled);
  throw new Error(configured ? Object.values(errors).join("；") : "请先配置 DEEPSEEK_API_KEY、QWEN_API_KEY 或 ARK_API_KEY。" );
}

export async function multiModelAnalyze(input: CustomerAIInput, analysisType: AIAnalysisType): Promise<AIAnalyzeResult> {
  const startedAt = Date.now();
  const outputs: { qwen?: string; deepseek?: string; doubao?: string } = {};
  const errors: Partial<Record<AIProvider, string>> = {};
  const models: string[] = [];
  let tokensInput = 0;
  let tokensOutput = 0;

  for (const provider of ["qwen", "deepseek", "doubao"] as const) {
    const config = getAIProviderConfig(provider);
    if (!config.enabled) {
      errors[provider] = config.disabledReason || `${config.label} 未配置`;
      continue;
    }
    const context = provider === "deepseek" ? outputs.qwen || "" : provider === "doubao" ? [outputs.qwen, outputs.deepseek].filter(Boolean).join("\n\n") : "";
    try {
      const output = await analyzeOne(input, provider, analysisType, context);
      outputs[provider] = output.content;
      models.push(`${provider}:${output.model}`);
      tokensInput += output.tokensInput;
      tokensOutput += output.tokensOutput;
    } catch (error) {
      errors[provider] = error instanceof Error ? error.message : `${provider} 调用失败`;
    }
  }
  const usedProviders = (Object.keys(outputs) as AIProvider[]);
  if (!usedProviders.length) throw new Error(Object.values(errors).join("；") || "没有可用的 AI Provider");
  return {
    provider: "multi",
    model: models.join(" + "),
    analysisMode: "multi",
    analysisType,
    result: { ...outputs, final: mergeMultiModelResult(outputs, errors) },
    latencyMs: Date.now() - startedAt,
    tokensInput,
    tokensOutput,
    status: Object.keys(errors).length ? "partial" : "success",
    errors,
    usedProviders,
  };
}

export function analyzeCustomerWithProviders(input: CustomerAIInput, options: { analysisMode: AIAnalysisMode; provider: AIProvider; analysisType: AIAnalysisType }) {
  if (options.analysisMode === "multi") return multiModelAnalyze(input, options.analysisType);
  if (options.analysisMode === "auto") return autoAnalyze(input, options.analysisType);
  return singleAnalyze(input, options.provider, options.analysisType);
}
