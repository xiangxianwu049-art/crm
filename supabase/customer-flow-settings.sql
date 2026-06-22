-- 盈川 CRM：客户流转设置
-- 可直接在 Supabase SQL Editor 重复执行，不删除现有数据。

create table if not exists public.customer_flow_settings (
  id uuid primary key default gen_random_uuid(),
  scope_key text not null unique,
  team_name text,
  is_active boolean not null default true,
  auto_open_sea_enabled boolean not null default true,
  inactive_days integer not null default 7 check (inactive_days >= 1),
  lost_contact_days integer not null default 30 check (lost_contact_days >= 1),
  auto_reassign_enabled boolean not null default false,
  reassign_after_days integer not null default 4 check (reassign_after_days >= 1),
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.customer_flow_settings (
  scope_key, team_name, is_active, auto_open_sea_enabled, inactive_days,
  lost_contact_days, auto_reassign_enabled, reassign_after_days, updated_by
)
values ('global', null, true, true, 7, 30, false, 4, 'system')
on conflict (scope_key) do nothing;

create index if not exists customer_flow_settings_team_name_idx
  on public.customer_flow_settings(team_name);

create or replace function public.set_customer_flow_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customer_flow_settings_set_updated_at on public.customer_flow_settings;
create trigger customer_flow_settings_set_updated_at
before update on public.customer_flow_settings
for each row execute function public.set_customer_flow_settings_updated_at();

grant select, insert, update, delete on public.customer_flow_settings to service_role;
revoke all on public.customer_flow_settings from anon, authenticated;
alter table public.customer_flow_settings enable row level security;

notify pgrst, 'reload schema';

select * from public.customer_flow_settings order by scope_key;
