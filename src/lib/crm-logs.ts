"use client";

import { useEffect, useState } from "react";
import { fetchLogs, insertLog } from "./supabase/crm-repository";
import { isSupabaseConfigured, reportSupabaseError } from "./supabase/client";

export type CrmLog = { id: string; customerId: string; customerName: string; operator: string; action: string; reason?: string; time: string };
const eventName = "crm-logs-updated";
const customerTransferActions = new Set([
  "客户创建",
  "领取客户",
  "取消重要客户",
  "转为重要客户",
  "进入公海",
  "转入再分配池",
  "转入公共池",
  "指定销售",
  "更换负责人",
  "系统自动转入公海",
  "系统自动转入再分配池",
]);

export function isCustomerTransferLog(log: Pick<CrmLog, "action">) {
  return customerTransferActions.has(log.action);
}

export async function appendCrmLog(log: Omit<CrmLog, "id" | "time">) {
  if (!isSupabaseConfigured()) return;
  await insertLog(log);
  window.dispatchEvent(new Event(eventName));
}

export function useCrmLogs() {
  const [logs, setLogs] = useState<CrmLog[]>([]);
  useEffect(() => {
    const load = async () => {
      const next = await fetchLogs();
      queueMicrotask(() => setLogs(next));
    };
    if (isSupabaseConfigured()) void load().catch((error) => reportSupabaseError("读取操作日志失败", error));
    const refresh = () => void load().catch((error) => reportSupabaseError("刷新操作日志失败", error));
    window.addEventListener(eventName, refresh);
    return () => window.removeEventListener(eventName, refresh);
  }, []);
  return logs;
}
