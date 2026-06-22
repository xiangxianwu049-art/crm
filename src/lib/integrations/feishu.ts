import "server-only";

import { createHmac } from "node:crypto";
import { getFeishuBotDeliverySettings } from "@/lib/feishu-bot-settings-server";

type FeishuBotBody = {
  msg_type: string;
  content?: Record<string, unknown>;
  card?: Record<string, unknown>;
};

export type FeishuBotPayload = string | FeishuBotBody;

export type FeishuBotResult = {
  ok: boolean;
  skipped?: boolean;
  message: string;
};

function signedBody(payload: FeishuBotPayload, secret?: string | null) {
  const body: FeishuBotBody = typeof payload === "string"
    ? { msg_type: "text", content: { text: payload } }
    : payload;
  const signingSecret = secret?.trim();
  if (!signingSecret) return body;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const sign = createHmac("sha256", `${timestamp}\n${signingSecret}`).update("").digest("base64");
  return { ...body, timestamp, sign };
}

export async function sendFeishuBotMessage(payload: FeishuBotPayload): Promise<FeishuBotResult> {
  const delivery = await getFeishuBotDeliverySettings().catch((error) => {
    console.warn("[Feishu bot] 读取数据库配置失败，回退环境变量：", error instanceof Error ? error.message : "未知错误");
    return {
      source: "env" as const,
      settings: {
        is_active: true,
        webhook_url: process.env.FEISHU_BOT_WEBHOOK_URL || null,
        secret: process.env.FEISHU_BOT_SECRET || null,
      },
    };
  });
  if (delivery.source === "database" && !delivery.settings.is_active) {
    console.warn("[Feishu bot] 数据库配置已关闭，已跳过推送。");
    return { ok: false, skipped: true, message: "飞书机器人已关闭" };
  }
  const webhook = delivery.settings.webhook_url?.trim();
  if (!webhook) {
    console.warn("[Feishu bot] Webhook 未配置，已跳过推送。");
    return { ok: false, skipped: true, message: "飞书机器人 Webhook 未配置" };
  }

  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(signedBody(payload, delivery.settings.secret)),
      signal: AbortSignal.timeout(5000),
    });
    const result = await response.json().catch(() => ({})) as { code?: number; StatusCode?: number; msg?: string; StatusMessage?: string };
    const success = response.ok && (result.code === undefined || result.code === 0) && (result.StatusCode === undefined || result.StatusCode === 0);
    if (!success) {
      const message = result.msg || result.StatusMessage || `HTTP ${response.status}`;
      console.warn("[Feishu bot] 推送失败：", message);
      return { ok: false, message };
    }
    console.info("[Feishu bot] 推送成功。");
    return { ok: true, message: "推送成功" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";
    console.warn("[Feishu bot] 推送失败：", message);
    return { ok: false, message };
  }
}
