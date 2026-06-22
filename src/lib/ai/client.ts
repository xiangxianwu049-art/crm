import { getAIProviderConfig } from "./providers";
import type { AIMessage, AIProvider, AIProviderCallResult } from "./types";

type OpenAICompatibleResponse = {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
};

function chatCompletionsUrl(baseUrl: string) {
  return `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

export async function callAIProvider(input: {
  provider: AIProvider;
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<AIProviderCallResult> {
  const config = getAIProviderConfig(input.provider);
  if (!config.enabled) throw new Error(config.disabledReason || `${config.label} 未配置`);

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 60_000);
  try {
    const response = await fetch(chatCompletionsUrl(config.baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        messages: input.messages,
        temperature: input.temperature ?? 0.35,
        max_tokens: input.maxTokens ?? 1400,
      }),
    });
    const raw = await response.json() as OpenAICompatibleResponse;
    if (!response.ok) throw new Error(raw.error?.message || `${config.label} 调用失败（${response.status}）`);
    const content = raw.choices?.[0]?.message?.content?.trim() || "";
    if (!content) throw new Error(`${config.label} 未返回分析内容`);
    return {
      content,
      provider: input.provider,
      model: config.model,
      latencyMs: Date.now() - startedAt,
      tokensInput: raw.usage?.prompt_tokens || 0,
      tokensOutput: raw.usage?.completion_tokens || 0,
      raw,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`${config.label} 请求超时`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

