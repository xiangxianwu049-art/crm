import type { AIModelConfig, AIProvider } from "./types";

const defaults: Record<AIProvider, { label: string; baseUrl: string; model: string }> = {
  deepseek: { label: "DeepSeek", baseUrl: "https://api.deepseek.com", model: "deepseek-chat" },
  qwen: { label: "通义千问", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus" },
  doubao: { label: "豆包", baseUrl: "https://ark.cn-beijing.volces.com/api/v3", model: "" },
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
};

const envNames: Record<AIProvider, { key: string; baseUrl: string; model: string }> = {
  deepseek: { key: "DEEPSEEK_API_KEY", baseUrl: "DEEPSEEK_BASE_URL", model: "DEEPSEEK_MODEL" },
  qwen: { key: "QWEN_API_KEY", baseUrl: "QWEN_BASE_URL", model: "QWEN_MODEL" },
  doubao: { key: "ARK_API_KEY", baseUrl: "ARK_BASE_URL", model: "ARK_MODEL" },
  openai: { key: "OPENAI_API_KEY", baseUrl: "OPENAI_BASE_URL", model: "OPENAI_MODEL" },
};

export function getAIProviderConfig(provider: AIProvider): AIModelConfig {
  const names = envNames[provider];
  const apiKey = process.env[names.key]?.trim() || "";
  const model = process.env[names.model]?.trim() || defaults[provider].model;
  const enabled = Boolean(apiKey && model);
  return {
    provider,
    label: defaults[provider].label,
    baseUrl: process.env[names.baseUrl]?.trim() || defaults[provider].baseUrl,
    apiKey,
    model,
    enabled,
    disabledReason: apiKey ? (model ? undefined : `请配置 ${names.model}`) : `请配置 ${names.key}`,
  };
}

export function getEnabledAIProviders() {
  return (["deepseek", "qwen", "doubao", "openai"] as AIProvider[])
    .map(getAIProviderConfig)
    .filter((config) => config.enabled);
}

export function getProviderLabel(provider: AIProvider) {
  return defaults[provider].label;
}

