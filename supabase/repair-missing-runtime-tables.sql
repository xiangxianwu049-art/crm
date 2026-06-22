-- 当前数据库已存在：
-- customers, follow_records, operation_logs, roles, users
-- 本脚本补齐代码仍在使用的 customer_notes 与 ai_analysis。
-- 按当前项目状态保持 customers RLS 关闭。

create table if not exists public.customer_notes (
  customer_id text primary key references public.customers(id) on delete cascade,
  content text not null default '',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_analysis (
  id text primary key,
  customer_id text not null references public.customers(id) on delete cascade,
  probability integer not null check (probability between 0 and 100),
  customer_grade text not null check (customer_grade in ('A', 'B', 'C')),
  risk_level text not null check (risk_level in ('低风险', '中风险', '高风险')),
  profile text not null,
  recommended_product text,
  next_action text not null,
  sales_script text not null,
  input_snapshot jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_notes_updated_at_idx
  on public.customer_notes(updated_at desc);

create index if not exists ai_analysis_customer_created_idx
  on public.ai_analysis(customer_id, completed_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customer_notes_set_updated_at on public.customer_notes;
create trigger customer_notes_set_updated_at
before update on public.customer_notes
for each row execute function public.set_updated_at();

drop trigger if exists ai_analysis_set_updated_at on public.ai_analysis;
create trigger ai_analysis_set_updated_at
before update on public.ai_analysis
for each row execute function public.set_updated_at();

grant usage on schema public to authenticated;
grant select on public.roles, public.users to authenticated;
grant select, insert, update, delete on
  public.customers,
  public.follow_records,
  public.operation_logs,
  public.customer_notes,
  public.ai_analysis
to authenticated;

revoke all on
  public.customers,
  public.follow_records,
  public.operation_logs,
  public.roles,
  public.users,
  public.customer_notes,
  public.ai_analysis
from anon;

alter table public.customer_notes enable row level security;
alter table public.ai_analysis enable row level security;
alter table public.follow_records enable row level security;
alter table public.operation_logs enable row level security;
alter table public.roles enable row level security;
alter table public.users enable row level security;

-- 按当前项目状态保留 customers RLS 关闭，避免影响已经正常工作的客户新增。
alter table public.customers disable row level security;

drop policy if exists "crm read roles" on public.roles;
drop policy if exists "authenticated read roles" on public.roles;
create policy "authenticated read roles"
on public.roles
for select
to authenticated
using (true);

drop policy if exists "crm read users" on public.users;
drop policy if exists "authenticated users read own profile" on public.users;
drop policy if exists "authenticated read users" on public.users;
create policy "authenticated read users"
on public.users
for select
to authenticated
using (true);

drop policy if exists "crm follow records all" on public.follow_records;
drop policy if exists "authenticated follow records all" on public.follow_records;
create policy "authenticated follow records all"
on public.follow_records
for all
to authenticated
using (true)
with check (true);

drop policy if exists "crm operation logs all" on public.operation_logs;
drop policy if exists "authenticated operation logs all" on public.operation_logs;
drop policy if exists "authenticated read operation logs" on public.operation_logs;
drop policy if exists "authenticated insert operation logs" on public.operation_logs;
drop policy if exists "authenticated delete operation logs" on public.operation_logs;
create policy "authenticated operation logs all"
on public.operation_logs
for all
to authenticated
using (true)
with check (true);

drop policy if exists "crm customer notes all"
  on public.customer_notes;
drop policy if exists "authenticated customer notes all"
  on public.customer_notes;
create policy "authenticated customer notes all"
on public.customer_notes
for all
to authenticated
using (exists (
  select 1 from public.customers
  where customers.id = customer_notes.customer_id
))
with check (exists (
  select 1 from public.customers
  where customers.id = customer_notes.customer_id
));

drop policy if exists "crm ai analysis all"
  on public.ai_analysis;
drop policy if exists "authenticated ai analysis all"
  on public.ai_analysis;
create policy "authenticated ai analysis all"
on public.ai_analysis
for all
to authenticated
using (exists (
  select 1 from public.customers
  where customers.id = ai_analysis.customer_id
))
with check (exists (
  select 1 from public.customers
  where customers.id = ai_analysis.customer_id
));

notify pgrst, 'reload schema';

-- 应返回代码使用的全部 7 张表。
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'customers',
    'follow_records',
    'operation_logs',
    'roles',
    'users',
    'customer_notes',
    'ai_analysis'
  )
order by table_name;

-- 检查全部业务表的 RLS 开关。
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'customers',
    'follow_records',
    'operation_logs',
    'roles',
    'users',
    'customer_notes',
    'ai_analysis'
  )
order by c.relname;

-- 检查已配置的 RLS 策略。
select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd
from pg_policies
where schemaname = 'public'
  and tablename in (
    'customers',
    'follow_records',
    'operation_logs',
    'roles',
    'users',
    'customer_notes',
    'ai_analysis'
  )
order by tablename, policyname;
