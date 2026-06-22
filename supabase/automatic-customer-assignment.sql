-- 盈川 CRM：新客户自动分配规则
-- 可直接在 Supabase SQL Editor 重复执行，不删除现有数据。

create table if not exists public.assignment_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  team_name text,
  source text,
  strategy text not null default 'round_robin'
    check (strategy in ('round_robin', 'least_customers')),
  assignee_usernames text[] not null default '{}'::text[],
  daily_limit integer not null default 0 check (daily_limit >= 0),
  priority integer not null default 100,
  is_active boolean not null default true,
  last_assignee_username text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assignment_logs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references public.assignment_rules(id) on delete set null,
  customer_id text not null references public.customers(id) on delete cascade,
  customer_name text not null,
  assigned_to text not null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists assignment_rules_active_priority_idx
  on public.assignment_rules(is_active, priority desc);

create index if not exists assignment_rules_team_source_idx
  on public.assignment_rules(team_name, source);

create index if not exists assignment_logs_created_at_idx
  on public.assignment_logs(created_at desc);

create index if not exists assignment_logs_assigned_to_created_idx
  on public.assignment_logs(assigned_to, created_at desc);

create index if not exists assignment_logs_customer_id_idx
  on public.assignment_logs(customer_id);

create or replace function public.set_assignment_rule_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists assignment_rules_set_updated_at on public.assignment_rules;
create trigger assignment_rules_set_updated_at
before update on public.assignment_rules
for each row execute function public.set_assignment_rule_updated_at();

grant select, insert, update, delete on public.assignment_rules, public.assignment_logs to service_role;
revoke all on public.assignment_rules, public.assignment_logs from anon, authenticated;

alter table public.assignment_rules enable row level security;
alter table public.assignment_logs enable row level security;

notify pgrst, 'reload schema';

select id, name, team_name, source, strategy, assignee_usernames, daily_limit, priority, is_active
from public.assignment_rules
order by priority desc, created_at;
