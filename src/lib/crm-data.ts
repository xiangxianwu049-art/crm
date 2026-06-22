export type CustomerPool = "mine" | "important" | "openSea" | "publicPool" | "reassign";

export type Customer = {
  id: string; name: string; company: string; phone: string; product: string;
  value: string; stage: string; owner: string; ownerId?: string; teamName?: string; days: number; level: string;
  pool: CustomerPool;
  reassignReason?: string; createdBy?: string;
  nextFollowAt?: string; source?: string; createdAt?: string; lostDays?: number;
  requestedAmount?: number; lastFollowAt?: string; lastFollowSummary?: string; leadFollowStatus?: string;
  currentOwnerAssignedAt?: string; currentOwnerAssignedBy?: string; currentOwnerFollowedAt?: string; isUnfollowedByCurrentOwner?: boolean;
  noteContent?: string; followCount?: number;
  wechat?: string; occupation?: string; providentFund?: string; monthlyIncome?: string;
  totalDebt?: string; onlineLoan?: string; creditCardDebt?: string; inquiryCount?: number;
  tags?: string[];
};

export const lifecycleStages = [
  "新线索", "资料收集", "资质初审", "方案匹配", "银行进件",
  "审批中", "已批复", "放款成功", "贷后维护",
] as const;
