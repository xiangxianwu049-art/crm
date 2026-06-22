import { Customer, lifecycleStages } from "./crm-data";
import { CrmLog } from "./crm-logs";

export type AiRiskLevel = "低风险" | "中风险" | "高风险";
export type AiPriority = "A" | "B" | "C";
export type AiSalesAnalysis = {
  id: string;
  completedAt: string;
  analysisText?: string;
  probability: number;
  priority: AiPriority;
  risk: AiRiskLevel;
  profile: string;
  recommendedProduct: string;
  nextAction: string;
  script: string;
  customerProfile?: string;
  corePain?: string;
  dealOpportunity?: string;
  mainObjection?: string;
  trustBreakthrough?: string;
  recommendedSolution?: string;
  phoneScript?: string;
  wechatScript?: string;
  managerAlert?: string;
  riskWarning?: string;
  summary?: string;
  mustAskQuestions?: string[];
  provider?: string;
  model?: string;
  analysisMode?: "single" | "auto" | "multi" | string;
  analysisType?: string;
  promptVersion?: string;
  qwenOutput?: string;
  deepseekOutput?: string;
  doubaoOutput?: string;
  finalOutput?: string;
  latencyMs?: number;
  tokensInput?: number;
  tokensOutput?: number;
  status?: string;
  errorMessage?: string;
  createdBy?: string;
};

export type AiAnalysisInput = {
  customer: Customer;
  customerNote: string;
  followRecords: { note: string; time: string }[];
  logs: CrmLog[];
};

export type AiTodo = {
  customer: Customer;
  label: string;
  reason: string;
  priority: number;
};

export function generateSimulatedAnalysis(input: AiAnalysisInput): AiSalesAnalysis {
  const { customer, customerNote, followRecords } = input;
  const latestFollow = followRecords[0]?.note.trim() || "";
  const combined = `${customerNote} ${followRecords.map((item) => item.note).join(" ")}`.trim();
  const stageIndex = Math.max(lifecycleStages.indexOf(customer.stage as typeof lifecycleStages[number]), 0);
  const tags = customer.tags || [];
  const strongSignals = findStrongSignals(combined);
  const strongSignalCount = strongSignals.length;
  const positiveHits = countHits(combined, ["明确", "急需", "同意", "认可", "签约", "进件", "补充资料", "额度", "办理", "可以", "方便", "约定"]);
  const negativeHits = countHits(combined, ["暂时不需要", "拒绝", "无人接", "未接通", "停机", "关机", "风险", "黑名单", "失联", "犹豫", "投诉"]);
  const assetHits = tags.filter((tag) => ["公积金", "房产", "车产", "打卡工资", "事业编", "公务员", "医生", "教师"].includes(tag)).length;
  const monthlyIncome = parseMoney(customer.monthlyIncome);
  const totalDebt = parseMoney(customer.totalDebt);
  const debtPressure = monthlyIncome > 0 ? totalDebt / (monthlyIncome * 12) : totalDebt > 0 ? 8 : 0;
  const inquiryCount = customer.inquiryCount || 0;
  const completeness = [
    customer.phone, customer.wechat, customer.company, customer.occupation,
    customer.monthlyIncome, customer.totalDebt, customer.providentFund,
  ].filter(Boolean).length;
  const contentSignature = textSignature(`${latestFollow}|${followRecords.length}`) % 7;
  const rawProbability = 30
    + stageIndex * 6
    + assetHits * 3
    + Math.min(positiveHits * 4, 20)
    + Math.min(strongSignalCount * 14, 35)
    + Math.min(followRecords.length * 2, 10)
    + completeness
    + contentSignature
    - Math.min(negativeHits * 7, 28)
    - Math.min(customer.days * 2, 18)
    - (inquiryCount >= 8 ? 12 : inquiryCount >= 5 ? 6 : 0)
    - (debtPressure >= 8 ? 12 : debtPressure >= 4 ? 6 : 0);
  const strongSignalFloor = strongSignals.includes("等待放款") ? 92
    : strongSignals.includes("已签约") ? 88
      : strongSignalCount >= 2 ? 82
        : strongSignalCount === 1 ? 68
          : 5;
  const probability = Math.max(strongSignalFloor, Math.min(98, Math.round(rawProbability)));
  const priority: AiPriority = strongSignalCount >= 2 || probability >= 72 ? "A" : probability >= 45 ? "B" : "C";
  const riskScore = negativeHits * 3 + Math.max(customer.days - 2, 0) + Math.max(inquiryCount - 3, 0) + (debtPressure >= 8 ? 5 : debtPressure >= 4 ? 2 : 0) - strongSignalCount * 5;
  const risk: AiRiskLevel = strongSignalCount >= 2 || strongSignals.includes("已签约") || strongSignals.includes("等待放款")
    ? "低风险"
    : riskScore >= 10 ? "高风险" : riskScore >= 5 ? "中风险" : "低风险";
  const recommendedProduct = recommendProduct(customer, debtPressure);
  const latestContext = latestFollow ? `结合最新跟进“${shortText(latestFollow, 28)}”` : "当前暂无有效跟进内容";
  const nextAction = buildNextAction(customer.stage, customer.days, latestFollow, positiveHits, negativeHits, strongSignals);
  const profile = buildProfile(assetHits, completeness, debtPressure, inquiryCount, positiveHits, negativeHits, strongSignals);
  const script = buildSalesScript(customer.name, recommendedProduct, latestFollow, risk);

  return {
    id: `${customer.id}-${new Date().toISOString()}`,
    completedAt: new Date().toLocaleString("zh-CN", { hour12: false }),
    probability,
    priority,
    risk,
    profile: `${profile}。${latestContext}，本次规则评分为 ${probability} 分。`,
    recommendedProduct,
    nextAction,
    script,
  };
}

function countHits(text: string, keywords: string[]) {
  return keywords.reduce((count, keyword) => count + (text.includes(keyword) ? 1 : 0), 0);
}

function findStrongSignals(text: string) {
  const signalPatterns = [
    { label: "已确认办理", pattern: /(已确认办理|确认办理|确定办理)/ },
    { label: "已预约面签", pattern: /(已预约面签|预约面签|面签预约|已约面签)/ },
    { label: "已发征信", pattern: /(已发征信|征信已发|已提供征信|征信报告已提供)/ },
    { label: "已发流水", pattern: /(已发流水|流水已发|已提供流水|银行流水已提供)/ },
    { label: "等待放款", pattern: /(等待放款|待放款|即将放款)/ },
    { label: "已签约", pattern: /(已签约|完成签约|签约完成)/ },
  ];
  return signalPatterns.filter(({ pattern }) => pattern.test(text)).map(({ label }) => label);
}

function parseMoney(value?: string) {
  return Number((value || "").replace(/[^\d.]/g, "")) || 0;
}

function textSignature(text: string) {
  return Array.from(text).reduce((total, character, index) => total + character.charCodeAt(0) * (index + 1), 0);
}

function shortText(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function recommendProduct(customer: Customer, debtPressure: number) {
  const tags = customer.tags || [];
  if (tags.includes("房产")) return debtPressure >= 4 ? "房产抵押债务重组方案" : "房产抵押贷";
  if (tags.includes("重组客户") || debtPressure >= 6) return "债务重组方案";
  if (["事业编", "公务员", "医生", "教师", "公积金", "打卡工资"].some((tag) => tags.includes(tag))) return "优质职业信用贷";
  if (/企业|经营|个体/.test(`${customer.company} ${customer.occupation} ${customer.product}`)) return "企业经营贷";
  return customer.product || "个人信用贷";
}

function buildNextAction(stage: string, days: number, latestFollow: string, positiveHits: number, negativeHits: number, strongSignals: string[]) {
  const context = latestFollow ? `针对最新反馈“${shortText(latestFollow, 24)}”` : "基于现有客户资料";
  if (strongSignals.includes("等待放款")) return `${context}，客户已进入放款等待阶段，建议立即核对放款账户、到账时间和贷后还款计划`;
  if (strongSignals.includes("已签约")) return `${context}，客户已完成签约，建议当天确认进件资料完整性并跟进审批或放款节点`;
  if (strongSignals.includes("已预约面签")) return `${context}，建议在面签前完成征信、流水、身份证明和签约材料复核，并再次确认面签时间地点`;
  if (strongSignals.includes("已发征信") || strongSignals.includes("已发流水")) return `${context}，建议当天完成征信与流水初审，明确可申请额度、产品方案和需补充材料`;
  if (strongSignals.includes("已确认办理")) return `${context}，客户已确认办理，建议立即锁定产品方案、资料清单和面签时间`;
  if (negativeHits > positiveHits) return `${context}，建议今天再次确认客户意愿，先解决异议并约定明确回访时间`;
  if (days >= 3) return `${context}，建议今天18点前联系客户，避免继续漏跟并确认当前贷款需求`;
  if (stage === "资料收集") return `${context}，建议列出缺失资料清单并确认最晚提交时间`;
  if (stage === "资质初审") return `${context}，建议核实征信查询、负债和收入稳定性后给出初审结论`;
  if (["方案匹配", "银行进件"].includes(stage)) return `${context}，建议确认推荐方案并推进银行进件材料`;
  if (["审批中", "已批复"].includes(stage)) return `${context}，建议同步审批进度并锁定签约或放款时间`;
  return `${context}，建议明确客户核心需求、意向额度和下一次跟进节点`;
}

function buildProfile(assetHits: number, completeness: number, debtPressure: number, inquiryCount: number, positiveHits: number, negativeHits: number, strongSignals: string[]) {
  const assetText = assetHits >= 2 ? "资产与职业标签较优" : assetHits === 1 ? "具备一项有效资质标签" : "资产与职业优势尚不明确";
  const dataText = completeness >= 6 ? "资料完整度较高" : completeness >= 4 ? "资料完整度一般" : "关键资料仍需补充";
  const riskText = debtPressure >= 8 || inquiryCount >= 8 ? "负债或征信查询压力较高" : debtPressure >= 4 || inquiryCount >= 5 ? "需关注负债与征信查询情况" : "当前财务风险信号有限";
  const intentText = strongSignals.length >= 2
    ? `已出现${strongSignals.join("、")}等强成交信号，客户处于高意向推进阶段`
    : strongSignals.length === 1
      ? `已出现${strongSignals[0]}强成交信号，建议优先推进`
      : positiveHits > negativeHits ? "客户意向偏积极" : negativeHits > positiveHits ? "客户存在明显异议或失联风险" : "客户意向仍需进一步确认";
  return `${assetText}，${dataText}，${riskText}，${intentText}`;
}

function buildSalesScript(name: string, product: string, latestFollow: string, risk: AiRiskLevel) {
  const followContext = latestFollow ? `您上次提到“${shortText(latestFollow, 22)}”，` : "";
  const riskContext = risk === "高风险" ? "我先帮您把风险点和可行路径说明清楚，" : "我已经重新核对了您的资料，";
  return `${name}您好，${followContext}${riskContext}目前更适合优先评估${product}。我想和您确认两个关键信息，并把下一步办理时间定下来，您现在方便沟通吗？`;
}

export function getAiReminderReasons(input: AiAnalysisInput) {
  const reasons: string[] = [];
  const text = `${input.customerNote} ${input.followRecords.map((item) => item.note).join(" ")}`;
  if (input.customer.days >= 3) reasons.push("超过3天未跟进");
  if (input.customer.days >= 5 && !["放款成功", "贷后维护"].includes(input.customer.stage)) reasons.push("客户长期停留当前阶段");
  if (/(明确|急需|额度|贷款需求|已签约|进件)/.test(text)) reasons.push("客户近期有明确贷款需求");
  if (input.logs.some((log) => log.action === "更新客户资料")) reasons.push("客户资料近期有更新");
  return reasons;
}

export function buildAiTodos(customers: Customer[]): AiTodo[] {
  return customers.flatMap((customer) => {
    const todos: AiTodo[] = [];
    if (customer.days >= 7) todos.push({ customer, label: "高风险流失客户", reason: `${customer.days}天未跟进，需立即联系`, priority: 100 + customer.days });
    else if (customer.days >= 3) todos.push({ customer, label: "超过3天未跟进客户", reason: `${customer.days}天未跟进`, priority: 80 + customer.days });
    if (customer.pool === "important") todos.push({ customer, label: "本周重点客户", reason: customer.nextFollowAt ? `下次跟进：${customer.nextFollowAt}` : "重要客户需重点推进", priority: 75 });
    if (["审批中", "已批复"].includes(customer.stage)) todos.push({ customer, label: "预计成交客户", reason: `当前阶段：${customer.stage}`, priority: 70 });
    if (customer.days === 0) todos.push({ customer, label: "今日必须联系客户", reason: "今日跟进计划", priority: 65 });
    return todos;
  }).sort((a, b) => b.priority - a.priority);
}
