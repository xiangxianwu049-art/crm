import type { AIAnalysisType, AIMessage, AIProvider, CustomerAIInput } from "./types";

const commonRules = [
  "你是资深贷款中介团队经理，同时懂销售心理学、客户跟进管理、信贷产品匹配和债务重组沟通。",
  "你不是客服，不要说空话；你要给销售一线能直接执行的建议。",
  "只分析当前客户，不分析员工表现，不评价销售能力，不输出员工评分。",
  "最终表达要像同行 CRM 的沟通摘要：自然、专业、信息密度适中，不要拆成很多销售指令。",
  "不要输出成交概率、客户等级、风险等级或复杂评分，不要写成银行风控报告。",
  "禁止承诺包过、保证下款、内部关系、特殊通道、100%能批；禁止建议伪造资料、隐瞒负债或规避风控；禁止恐吓客户。",
  "允许提‘年化4左右’作为方向，但必须明确：需要结合征信、收入、负债、公积金、单位性质和资料审核结果，不能说死。",
].join("\n");

const customerAnalysisJson = `只返回合法 JSON，不要使用 Markdown 代码块，不要增加 JSON 之外的说明：
{
  "customerAnalysis": {
    "summary": "一整段自然语言沟通摘要",
    "tags": ["2-6个短标签"],
    "opportunities": ["最多3条成交机会点"],
    "nextSteps": ["最多3条下一步建议"]
  }
}
summary 必须覆盖客户背景、职业或业务情况、当前痛点、核心需求、关注点、对方案的兴趣、成交机会和下一步建议。
summary 必须是一整段自然语言，控制在220-360个中文字符，不要使用标题、编号、列表、电话话术或大段方案说明。
在 summary 中只对最关键短语使用以下标记：[[pain:痛点]]、[[need:需求]]、[[hope:希望]]、[[interest:兴趣信号]]、[[risk:风险]]、[[next:下一步]]。
关键词标记最多使用5处，每处只标记短语，不能标记整句或整段。
tags 必须是2-6个短标签，每个不超过10个字；opportunities 和 nextSteps 各不超过3条，每条不超过45个字。`;

const formats: Record<AIProvider, string> = {
  qwen: "【客户画像】\n【沟通摘要】\n【客户当前阶段】\n【核心需求】\n【资料缺口】\n【客户抗拒点】",
  deepseek: "【策略判断】\n【最大卡点】\n【客户需求】\n【成交机会点】\n【风险点】\n【下一步建议】",
  doubao: customerAnalysisJson,
  openai: customerAnalysisJson,
};

function providerTask(provider: AIProvider) {
  if (provider === "qwen") return "只负责准确整理客户资料和沟通事实，生成一段自然的沟通摘要，提取当前阶段、资料缺口、真实需求和抗拒点。不要分析员工。";
  if (provider === "deepseek") return "只从客户分析角度判断客户痛点、需求、风险、成交机会和下一步建议。不要评价员工，不要写成风控报告。";
  if (provider === "doubao") return "结合客户资料及前序模型结论，润色成自然、专业、像同行 CRM 的最终客户沟通分析。不要写客服话术，不要评价员工。";
  return "综合客户资料和沟通记录，生成自然、专业的最终客户沟通分析。不要分析员工。";
}

export function buildProviderMessages(input: CustomerAIInput, provider: AIProvider, analysisType: AIAnalysisType, context = ""): AIMessage[] {
  return [
    { role: "system", content: commonRules },
    { role: "user", content: [
      `分析类型：${analysisType}`,
      providerTask(provider),
      `请严格按以下格式输出，缺少资料时明确写“资料不足”：\n${formats[provider]}`,
      context ? `前序模型结果，仅作为参考：\n${context}` : "",
      `已脱敏客户资料：\n${input.inputSummary}`,
    ].filter(Boolean).join("\n\n") },
  ];
}

export const promptVersion = "customer-communication-analysis-v3";
