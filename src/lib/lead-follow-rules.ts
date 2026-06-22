export const followMethods = ["电话", "微信", "短信", "语音", "面谈", "视频沟通", "资料沟通", "方案沟通", "其他"] as const;
export const followResults = ["未接通", "无人接", "关机", "停机", "空号", "已接通", "已加微信", "微信已回复", "客户已回复", "客户考虑", "资料待补", "已提供资料", "约面谈", "已约面谈", "到店", "到现场", "已沟通需求", "明确拒绝", "不符合", "暂时不需要", "继续跟进"] as const;

const effectiveResults = new Set(["已接通", "已加微信", "微信已回复", "客户已回复", "已提供资料", "约面谈", "已约面谈", "到店", "到现场", "已沟通需求"]);
const invalidResults = new Set(["空号", "停机", "不符合"]);
const rejectedResults = new Set(["明确拒绝"]);
const exemptionResults = new Set(["空号", "停机", "已加微信", "微信已回复", "客户已回复", "已提供资料", "约面谈", "已约面谈", "到店", "到现场", "已沟通需求", "明确拒绝", "不符合", "暂时不需要"]);
const aiTriggerResults = new Set(["已接通", "已加微信", "微信已回复", "客户已回复", "已提供资料", "约面谈", "已约面谈", "到店", "到现场", "已沟通需求"]);
const effectiveKeywords = ["已接通", "已加微信", "微信已回复", "客户已回复", "客户回复", "已回复", "已提供资料", "提供资料", "已发资料", "已发征信", "已发流水", "已约面谈", "约面谈", "面谈", "到店", "到现场", "客户到现场", "已沟通需求", "资料沟通", "方案沟通"];
const invalidKeywords = ["不符合", "空号", "停机"];
const rejectedKeywords = ["明确拒绝", "客户明确拒绝", "暂时不需要"];

function includesAny(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.includes(keyword));
}

function signalText(result: string | null | undefined, content: string | null | undefined, tags?: unknown) {
  return `${result || ""} ${content || ""} ${tags ? JSON.stringify(tags) : ""}`;
}

export function classifyFollowResult(result: string, content: string) {
  const detailed = content.trim().length >= 8 && !["已跟进", "跟进了", "联系过"].includes(content.trim());
  const signals = signalText(result, content);
  const repeatedShutdown = result === "关机" && /多次|再次|连续|第[二三四五六七八2-8]次/.test(content);
  const temporaryNoNeed = /暂时不需要/.test(content);
  const isEffectiveContact = effectiveResults.has(result) || includesAny(signals, effectiveKeywords);
  const isInvalidContact = invalidResults.has(result) || includesAny(signals, invalidKeywords);
  const isRejected = rejectedResults.has(result) || includesAny(signals, rejectedKeywords);
  const noNeedFullFollow = exemptionResults.has(result) || isEffectiveContact || isInvalidContact || isRejected || (detailed && (repeatedShutdown || temporaryNoNeed));
  const leadFollowStatus = isEffectiveContact
    ? "effective"
    : isInvalidContact
      ? "invalid"
      : isRejected || temporaryNoNeed
        ? "rejected"
        : "contacted";

  return {
    isEffectiveContact,
    isInvalidContact,
    noNeedFullFollow,
    noNeedReason: noNeedFullFollow ? `${result}：${content.trim()}` : null,
    leadFollowStatus,
    shouldTriggerAi: aiTriggerResults.has(result) || includesAny(signals, effectiveKeywords),
  };
}

export function isValidFollowAttempt(method: string | null, result: string | null, content: string | null, tags?: unknown) {
  const hasMethod = Boolean(method && followMethods.includes(method as typeof followMethods[number]));
  const normalizedContent = content?.trim() || "";
  const hasMeaningfulContent = normalizedContent.length >= 4 && !["已跟进", "跟进了", "联系过"].includes(normalizedContent);
  const hasStructuredResult = Boolean(result?.trim());
  const hasTags = Array.isArray(tags) ? tags.length > 0 : Boolean(tags);
  return hasMethod && (hasStructuredResult || hasMeaningfulContent || hasTags);
}

export function classifyStoredFollow(record: { result?: string | null; content?: string | null; note?: string | null; tags?: unknown; is_effective_contact?: boolean | null; is_invalid_contact?: boolean | null; no_need_full_follow?: boolean | null }) {
  const content = record.content || record.note || "";
  const signals = signalText(record.result, content, record.tags);
  const detailed = content.trim().length >= 8 && !["已跟进", "跟进了", "联系过"].includes(content.trim());
  const repeatedShutdown = record.result === "关机" && /多次|再次|连续|第[二三四五六七八2-8]次/.test(content);
  const temporaryNoNeed = /暂时不需要/.test(signals);
  const effective = Boolean(record.is_effective_contact) || includesAny(signals, effectiveKeywords);
  const invalid = Boolean(record.is_invalid_contact) || includesAny(signals, invalidKeywords);
  const rejected = includesAny(signals, rejectedKeywords);
  const exempt = Boolean(record.no_need_full_follow) || effective || invalid || rejected || (detailed && (repeatedShutdown || temporaryNoNeed));
  return { effective, invalid, rejected, exempt, resolved: effective || invalid || rejected };
}
