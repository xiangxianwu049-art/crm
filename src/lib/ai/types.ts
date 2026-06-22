import type { CustomerRow, Json } from "@/lib/supabase/database.types";

export type AIProvider = "deepseek" | "qwen" | "doubao" | "openai";
export type AIProviderSelection = AIProvider | "auto" | "multi";
export type AIAnalysisMode = "single" | "auto" | "multi";
export type AIAnalysisType = "customer_analysis" | "sales_script" | "supervisor_advice";

export type AIMessage = { role: "system" | "user" | "assistant"; content: string };

export type AIModelConfig = {
  provider: AIProvider;
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  disabledReason?: string;
};

export type AIProviderCallResult = {
  content: string;
  provider: AIProvider;
  model: string;
  latencyMs: number;
  tokensInput: number;
  tokensOutput: number;
  raw: unknown;
};

export type CustomerFollowRecordInput = {
  method: string;
  result: string;
  content: string;
  createdAt: string;
};

export type CustomerAIInput = {
  customerId: string;
  customerName: string;
  customerTitle: string;
  profile: Record<string, string | number | string[]>;
  customerNote: string;
  followRecords: CustomerFollowRecordInput[];
  inputSummary: string;
  inputSnapshot: Json;
};

export type AIAnalyzeRequest = {
  customerId: string;
  provider?: AIProviderSelection;
  analysisMode?: AIAnalysisMode;
  analysisType?: AIAnalysisType;
};

export type MultiModelAnalysisResult = {
  qwen?: string;
  deepseek?: string;
  doubao?: string;
  openai?: string;
  final: string;
};

export type CustomerCommunicationAnalysis = {
  summary: string;
  tags: string[];
  opportunities: string[];
  nextSteps: string[];
};

export type AIAnalyzeResult = {
  provider: AIProviderSelection;
  model: string;
  analysisMode: AIAnalysisMode;
  analysisType: AIAnalysisType;
  result: MultiModelAnalysisResult;
  latencyMs: number;
  tokensInput: number;
  tokensOutput: number;
  status: "success" | "partial";
  errors: Partial<Record<AIProvider, string>>;
  usedProviders: AIProvider[];
};

export type CustomerForAI = CustomerRow;
