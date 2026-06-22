create table if not exists public.feishu_bot_settings (
  id text primary key default 'default',
  bot_name text not null default '盈川CRM提醒机器人',
  bot_type text not null default '飞书自定义群机器人',
  webhook_url text,
  secret text,
  message_keyword text default '盈川CRM',
  is_active boolean not null default true,
  followup_enabled boolean not null default true,
  leak_enabled boolean not null default true,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists feishu_bot_settings_active_idx
on public.feishu_bot_settings(is_active);

insert into public.feishu_bot_settings (
  id,
  bot_name,
  bot_type,
  message_keyword,
  is_active,
  followup_enabled,
  leak_enabled,
  updated_by
)
values (
  'default',
  '盈川CRM提醒机器人',
  '飞书自定义群机器人',
  '盈川CRM',
  true,
  true,
  true,
  'system'
)
on conflict (id) do update set
  bot_name = coalesce(public.feishu_bot_settings.bot_name, excluded.bot_name),
  bot_type = coalesce(public.feishu_bot_settings.bot_type, excluded.bot_type),
  message_keyword = coalesce(public.feishu_bot_settings.message_keyword, excluded.message_keyword),
  updated_at = now();

notify pgrst, 'reload schema';
