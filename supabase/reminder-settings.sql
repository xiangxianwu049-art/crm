-- 盈川 CRM：提醒设置
-- 可直接在 Supabase SQL Editor 重复执行，不删除现有数据。

create table if not exists public.reminder_settings (
  id uuid primary key default gen_random_uuid(),
  scope_key text not null unique,
  team_name text,
  is_active boolean not null default true,
  today_follow_enabled boolean not null default true,
  overdue_enabled boolean not null default true,
  inactive_enabled boolean not null default true,
  inactive_days integer not null default 3 check (inactive_days >= 1),
  feishu_followup_enabled boolean not null default true,
  feishu_leak_enabled boolean not null default true,
  morning_push_time text not null default '10:30',
  evening_push_time text not null default '17:30',
  night_push_time text not null default '20:30',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.reminder_settings (
  scope_key,
  team_name,
  is_active,
  today_follow_enabled,
  overdue_enabled,
  inactive_enabled,
  inactive_days,
  feishu_followup_enabled,
  feishu_leak_enabled,
  morning_push_time,
  evening_push_time,
  night_push_time,
  updated_by
)
values ('global', null, true, true, true, true, 3, true, true, '10:30', '17:30', '20:30', 'system')
on conflict (scope_key) do nothing;

create index if not exists reminder_settings_team_name_idx
  on public.reminder_settings(team_name);

create or replace function public.set_reminder_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists reminder_settings_set_updated_at on public.reminder_settings;
create trigger reminder_settings_set_updated_at
before update on public.reminder_settings
for each row execute function public.set_reminder_settings_updated_at();

grant select, insert, update, delete on public.reminder_settings to service_role;
revoke all on public.reminder_settings from anon, authenticated;
alter table public.reminder_settings enable row level security;

notify pgrst, 'reload schema';

select * from public.reminder_settings order by scope_key;
