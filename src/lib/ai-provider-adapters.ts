import type { AIAnalysisMode, AIAnalysisType, AIProvider } from "./ai/types";
import type { AiSalesAnalysis } from "./ai-sales-assistant";

type AnalyzeResponse = {
  success?: boolean;
  analysis?: AiSalesAnalysis;
  error?: string;
  message?: string;
};

export async function analyzeCustomer(customerId: string, options?: {
  analysisMode?: AIAnalysisMode;
  provider?: AIProvider;
  analysisType?: AIAnalysisType;
}): Promise<AiSalesAnalysis> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("/api/ai/analyze-customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ customerId, ...options }),
      });
      const result = await response.json() as AnalyzeResponse;
      if (!response.ok || !result.success || !result.analysis) throw new Error(result.error || result.message || "AI分析失败，请稍后重试");
      return result.analysis;
    } catch (error) {
      if (attempt === 1 || !(error instanceof TypeError)) throw error;
    }
  }
  throw new Error("AI分析失败，请稍后重试");
}

