import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/server-client";

export type FeishuBotSettings = {
  id: string;
  bot_name: string;
  bot_type: string;
  webhook_url: string | null;
  secret: string | null;
  message_keyword: string | null;
  is_active: boolean;
  followup_enabled: boolean;
  leak_enabled: boolean;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SafeFeishuBotSettings = Omit<FeishuBotSettings, "webhook_url" | "secret"> & {
  webhook_configured: boolean;
  secret_configured: boolean;
};

export const defaultFeishuBotSettings = {
  id: "default",
  bot_name: "盈川CRM提醒机器人",
  bot_type: "飞书自定义群机器人",
  webhook_url: null,
  secret: null,
  message_keyword: "盈川CRM",
  is_active: true,
  followup_enabled: true,
  leak_enabled: true,
  updated_by: null,
};

export function isMissingFeishuBotSettingsTable(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205"
    || error?.code === "42P01"
    || Boolean(error?.message?.includes("feishu_bot_settings"));
}

function toSafeSettings(settings: FeishuBotSettings): SafeFeishuBotSettings {
  const { webhook_url: webhookUrl, secret, ...rest } = settings;
  return {
    ...rest,
    webhook_configured: Boolean(webhookUrl),
    secret_configured: Boolean(secret),
  };
}

export async function getFeishuBotSettingsSafe() {
  const supabase = getSupabaseAdminClient();
  const result = await supabase.from("feishu_bot_settings").select("*").eq("id", "default").maybeSingle();
  if (isMissingFeishuBotSettingsTable(result.error)) {
    return {
      settings: toSafeSettings({
        ...defaultFeishuBotSettings,
        webhook_url: process.env.FEISHU_BOT_WEBHOOK_URL || null,
        secret: process.env.FEISHU_BOT_SECRET || null,
        created_at: "",
        updated_at: "",
      }),
      tableReady: false,
      envFallback: Boolean(process.env.FEISHU_BOT_WEBHOOK_URL),
    };
  }
  if (result.error) throw result.error;
  const settings = (result.data || {
    ...defaultFeishuBotSettings,
    webhook_url: process.env.FEISHU_BOT_WEBHOOK_URL || null,
    secret: process.env.FEISHU_BOT_SECRET || null,
    created_at: "",
    updated_at: "",
  }) as FeishuBotSettings;
  return { settings: toSafeSettings(settings), tableReady: true, envFallback: false };
}

export async function getFeishuBotDeliverySettings() {
  const supabase = getSupabaseAdminClient();
  const result = await supabase.from("feishu_bot_settings").select("*").eq("id", "default").maybeSingle();
  if (isMissingFeishuBotSettingsTable(result.error)) {
    return {
      tableReady: false,
      source: "env" as const,
      settings: {
        ...defaultFeishuBotSettings,
        webhook_url: process.env.FEISHU_BOT_WEBHOOK_URL || null,
        secret: process.env.FEISHU_BOT_SECRET || null,
      },
    };
  }
  if (result.error) throw result.error;
  if (result.data) return { tableReady: true, source: "database" as const, settings: result.data as FeishuBotSettings };
  return {
    tableReady: true,
    source: "env" as const,
    settings: {
      ...defaultFeishuBotSettings,
      webhook_url: process.env.FEISHU_BOT_WEBHOOK_URL || null,
      secret: process.env.FEISHU_BOT_SECRET || null,
    },
  };
}
