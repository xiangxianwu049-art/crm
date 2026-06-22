-- 盈川 CRM / Supabase 完整修复脚本
-- 可重复执行；不使用全局事务；不引用 auth.users 外键。

create table if not exists public.roles (
  id text primary key,
  name text not null unique,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.users (
  id uuid primary key,
  username text not null unique,
  display_name text not null,
  password text not null default 'SUPABASE_AUTH',
  auth_email text,
  role_id text not null default 'sales',
  team_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customers (
  id text primary key,
  name text not null,
  company text not null default '个人客户',
  phone text not null default '',
  product text not null default '个人信用贷',
  value text not null default '¥ 0',
  stage text not null default '新线索',
  owner text not null default '未分配',
  days integer not null default 0,
  level text not null default 'B',
  pool text not null default 'publicPool',
  next_follow_at text,
  source text,
  created_date text,
  lost_days integer not null default 0,
  wechat text,
  occupation text,
  provident_fund text,
  monthly_income text,
  total_debt text,
  online_loan text,
  credit_card_debt text,
  inquiry_count integer not null default 0,
  tags text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.follow_records (
  id text primary key,
  customer_id text not null references public.customers(id) on delete cascade,
  action text not null default '跟进备注',
  note text not null,
  user_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_notes (
  customer_id text primary key references public.customers(id) on delete cascade,
  content text not null default '',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.operation_logs (
  id text primary key,
  customer_id text,
  customer_name text not null,
  operator text not null,
  action text not null,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_analysis (
  id text primary key,
  customer_id text not null references public.customers(id) on delete cascade,
  probability integer not null,
  customer_grade text not null,
  risk_level text not null,
  profile text not null,
  recommended_product text,
  next_action text not null,
  sales_script text not null,
  input_snapshot jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 修复此前只执行最小脚本时可能缺失的列。
alter table public.roles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.roles add column if not exists created_at timestamptz not null default now();
alter table public.roles add column if not exists updated_at timestamptz not null default now();

alter table public.users add column if not exists username text;
alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists password text not null default 'SUPABASE_AUTH';
alter table public.users add column if not exists auth_email text;
alter table public.users add column if not exists role_id text not null default 'sales';
alter table public.users add column if not exists team_name text;
alter table public.users add column if not exists is_active boolean not null default true;
alter table public.users add column if not exists created_at timestamptz not null default now();
alter table public.users add column if not exists updated_at timestamptz not null default now();

alter table public.customers add column if not exists company text not null default '个人客户';
alter table public.customers add column if not exists phone text not null default '';
alter table public.customers add column if not exists product text not null default '个人信用贷';
alter table public.customers add column if not exists value text not null default '¥ 0';
alter table public.customers add column if not exists stage text not null default '新线索';
alter table public.customers add column if not exists owner text not null default '未分配';
alter table public.customers add column if not exists days integer not null default 0;
alter table public.customers add column if not exists level text not null default 'B';
alter table public.customers add column if not exists pool text not null default 'publicPool';
alter table public.customers add column if not exists next_follow_at text;
alter table public.customers add column if not exists source text;
alter table public.customers add column if not exists created_date text;
alter table public.customers add column if not exists lost_days integer not null default 0;
alter table public.customers add column if not exists wechat text;
alter table public.customers add column if not exists occupation text;
alter table public.customers add column if not exists provident_fund text;
alter table public.customers add column if not exists monthly_income text;
alter table public.customers add column if not exists total_debt text;
alter table public.customers add column if not exists online_loan text;
alter table public.customers add column if not exists credit_card_debt text;
alter table public.customers add column if not exists inquiry_count integer not null default 0;
alter table public.customers add column if not exists tags text[] not null default '{}'::text[];
alter table public.customers add column if not exists created_at timestamptz not null default now();
alter table public.customers add column if not exists updated_at timestamptz not null default now();

alter table public.follow_records add column if not exists action text not null default '跟进备注';
alter table public.follow_records add column if not exists note text;
alter table public.follow_records add column if not exists user_name text;
alter table public.follow_records add column if not exists created_at timestamptz not null default now();
alter table public.follow_records add column if not exists updated_at timestamptz not null default now();

alter table public.customer_notes add column if not exists content text not null default '';
alter table public.customer_notes add column if not exists updated_by text;
alter table public.customer_notes add column if not exists created_at timestamptz not null default now();
alter table public.customer_notes add column if not exists updated_at timestamptz not null default now();

alter table public.operation_logs add column if not exists customer_id text;
alter table public.operation_logs add column if not exists customer_name text;
alter table public.operation_logs add column if not exists operator text;
alter table public.operation_logs add column if not exists action text;
alter table public.operation_logs add column if not exists reason text;
alter table public.operation_logs add column if not exists created_at timestamptz not null default now();
alter table public.operation_logs add column if not exists updated_at timestamptz not null default now();

alter table public.ai_analysis add column if not exists probability integer;
alter table public.ai_analysis add column if not exists customer_grade text;
alter table public.ai_analysis add column if not exists risk_level text;
alter table public.ai_analysis add column if not exists profile text;
alter table public.ai_analysis add column if not exists recommended_product text;
alter table public.ai_analysis add column if not exists next_action text;
alter table public.ai_analysis add column if not exists sales_script text;
alter table public.ai_analysis add column if not exists input_snapshot jsonb not null default '{}'::jsonb;
alter table public.ai_analysis add column if not exists completed_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists created_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists updated_at timestamptz not null default now();

-- 与现有 UI 对齐：客户等级支持 S/A/B/C。
alter table public.customers drop constraint if exists customers_level_check;
alter table public.customers
  add constraint customers_level_check check (level in ('S', 'A', 'B', 'C')) not valid;
alter table public.customers validate constraint customers_level_check;

alter table public.customers drop constraint if exists customers_pool_check;
alter table public.customers
  add constraint customers_pool_check
  check (pool in ('mine', 'important', 'openSea', 'publicPool')) not valid;
alter table public.customers validate constraint customers_pool_check;

alter table public.ai_analysis drop constraint if exists ai_analysis_probability_check;
alter table public.ai_analysis
  add constraint ai_analysis_probability_check check (probability between 0 and 100) not valid;
alter table public.ai_analysis validate constraint ai_analysis_probability_check;

alter table public.ai_analysis drop constraint if exists ai_analysis_customer_grade_check;
alter table public.ai_analysis
  add constraint ai_analysis_customer_grade_check check (customer_grade in ('A', 'B', 'C')) not valid;
alter table public.ai_analysis validate constraint ai_analysis_customer_grade_check;

alter table public.ai_analysis drop constraint if exists ai_analysis_risk_level_check;
alter table public.ai_analysis
  add constraint ai_analysis_risk_level_check check (risk_level in ('低风险', '中风险', '高风险')) not valid;
alter table public.ai_analysis validate constraint ai_analysis_risk_level_check;

create unique index if not exists users_username_uidx on public.users(username);
create unique index if not exists users_auth_email_uidx on public.users(auth_email) where auth_email is not null;
create index if not exists users_role_id_idx on public.users(role_id);
create index if not exists users_team_name_idx on public.users(team_name);
create index if not exists customers_owner_idx on public.customers(owner);
create index if not exists customers_pool_idx on public.customers(pool);
create index if not exists customers_stage_idx on public.customers(stage);
create index if not exists customers_level_idx on public.customers(level);
create index if not exists customers_created_at_idx on public.customers(created_at desc);
create index if not exists follow_records_customer_created_idx on public.follow_records(customer_id, created_at desc);
create index if not exists customer_notes_updated_at_idx on public.customer_notes(updated_at desc);
create index if not exists operation_logs_customer_created_idx on public.operation_logs(customer_id, created_at desc);
create index if not exists ai_analysis_customer_created_idx on public.ai_analysis(customer_id, completed_at desc);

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

drop trigger if exists roles_set_updated_at on public.roles;
create trigger roles_set_updated_at before update on public.roles
for each row execute function public.set_updated_at();

drop trigger if exists users_set_updated_at on public.users;
create trigger users_set_updated_at before update on public.users
for each row execute function public.set_updated_at();

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at before update on public.customers
for each row execute function public.set_updated_at();

drop trigger if exists follow_records_set_updated_at on public.follow_records;
create trigger follow_records_set_updated_at before update on public.follow_records
for each row execute function public.set_updated_at();

drop trigger if exists customer_notes_set_updated_at on public.customer_notes;
create trigger customer_notes_set_updated_at before update on public.customer_notes
for each row execute function public.set_updated_at();

drop trigger if exists operation_logs_set_updated_at on public.operation_logs;
create trigger operation_logs_set_updated_at before update on public.operation_logs
for each row execute function public.set_updated_at();

drop trigger if exists ai_analysis_set_updated_at on public.ai_analysis;
create trigger ai_analysis_set_updated_at before update on public.ai_analysis
for each row execute function public.set_updated_at();

insert into public.roles (id, name, permissions)
values
  ('boss', '老板', '{"menus":["my-customers","important-customers","open-sea-customers","public-pool","dashboard","customers-manage","follow-ups","sales-analysis","employees","products","knowledge","permissions"]}'::jsonb),
  ('admin', '管理员', '{"menus":["my-customers","important-customers","open-sea-customers","public-pool","dashboard","customers-manage","follow-ups","sales-analysis","employees","products","knowledge","permissions"]}'::jsonb),
  ('manager', '销售主管', '{"menus":["my-customers","important-customers","public-pool","customers-manage","follow-ups","sales-analysis"]}'::jsonb),
  ('sales', '销售员', '{"menus":["my-customers","important-customers","follow-ups"]}'::jsonb)
on conflict (id) do update
set name = excluded.name, permissions = excluded.permissions, updated_at = now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'users_role_id_fkey'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_role_id_fkey
      foreign key (role_id) references public.roles(id) on update cascade;
  end if;
end
$$;

create or replace function public.current_crm_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role_id from public.users where id = auth.uid()
$$;

create or replace function public.resolve_crm_login_email(login_username text)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(u.auth_email, a.email)
  from public.users u
  left join auth.users a on a.id = u.id
  where lower(u.username) = lower(trim(login_username))
    and u.is_active = true
  limit 1
$$;

revoke all on function public.resolve_crm_login_email(text) from public;
grant execute on function public.resolve_crm_login_email(text) to anon, authenticated;

create or replace function public.current_crm_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select display_name from public.users where id = auth.uid()
$$;

grant execute on function public.current_crm_role() to authenticated;
grant execute on function public.current_crm_name() to authenticated;

grant usage on schema public to authenticated;
grant select on public.roles, public.users to authenticated;
grant select, insert, update, delete on
  public.customers,
  public.follow_records,
  public.customer_notes,
  public.operation_logs,
  public.ai_analysis
to authenticated;

revoke all on public.roles, public.users, public.customers, public.follow_records,
  public.customer_notes, public.operation_logs, public.ai_analysis from anon;

alter table public.roles enable row level security;
alter table public.users enable row level security;
alter table public.customers enable row level security;
alter table public.follow_records enable row level security;
alter table public.customer_notes enable row level security;
alter table public.operation_logs enable row level security;
alter table public.ai_analysis enable row level security;

drop policy if exists "crm read roles" on public.roles;
drop policy if exists "authenticated read roles" on public.roles;
create policy "authenticated read roles" on public.roles
for select to authenticated using (true);

drop policy if exists "crm read users" on public.users;
drop policy if exists "authenticated users read own profile" on public.users;
drop policy if exists "authenticated read users" on public.users;
create policy "authenticated read users" on public.users
for select to authenticated
using (
  id = auth.uid()
  or public.current_crm_role() in ('boss', 'admin', 'manager')
);

drop policy if exists "crm customers all" on public.customers;
drop policy if exists "authenticated customers all" on public.customers;
drop policy if exists "authenticated read customers" on public.customers;
drop policy if exists "authenticated insert customers" on public.customers;
drop policy if exists "authenticated update customers" on public.customers;
drop policy if exists "authenticated delete customers" on public.customers;

create policy "authenticated read customers" on public.customers
for select to authenticated
using (
  public.current_crm_role() in ('boss', 'admin', 'manager')
  or owner = public.current_crm_name()
  or pool in ('openSea', 'publicPool')
);

create policy "authenticated insert customers" on public.customers
for insert to authenticated
with check (
  public.current_crm_role() in ('boss', 'admin', 'manager')
  or owner = public.current_crm_name()
);

create policy "authenticated update customers" on public.customers
for update to authenticated
using (
  public.current_crm_role() in ('boss', 'admin', 'manager')
  or owner = public.current_crm_name()
  or pool = 'openSea'
)
with check (
  public.current_crm_role() in ('boss', 'admin', 'manager')
  or owner = public.current_crm_name()
  or pool = 'openSea'
);

create policy "authenticated delete customers" on public.customers
for delete to authenticated
using (public.current_crm_role() in ('boss', 'admin'));

drop policy if exists "crm follow records all" on public.follow_records;
drop policy if exists "authenticated follow records all" on public.follow_records;
create policy "authenticated follow records all" on public.follow_records
for all to authenticated
using (exists (select 1 from public.customers where id = customer_id))
with check (exists (select 1 from public.customers where id = customer_id));

drop policy if exists "crm customer notes all" on public.customer_notes;
drop policy if exists "authenticated customer notes all" on public.customer_notes;
create policy "authenticated customer notes all" on public.customer_notes
for all to authenticated
using (exists (select 1 from public.customers where id = customer_id))
with check (exists (select 1 from public.customers where id = customer_id));

drop policy if exists "crm operation logs all" on public.operation_logs;
drop policy if exists "authenticated operation logs all" on public.operation_logs;
drop policy if exists "authenticated read operation logs" on public.operation_logs;
drop policy if exists "authenticated insert operation logs" on public.operation_logs;
drop policy if exists "authenticated delete operation logs" on public.operation_logs;

create policy "authenticated read operation logs" on public.operation_logs
for select to authenticated
using (
  public.current_crm_role() in ('boss', 'admin', 'manager')
  or operator = public.current_crm_name()
  or exists (select 1 from public.customers where id = customer_id)
);

create policy "authenticated insert operation logs" on public.operation_logs
for insert to authenticated
with check (true);

create policy "authenticated delete operation logs" on public.operation_logs
for delete to authenticated
using (public.current_crm_role() in ('boss', 'admin'));

drop policy if exists "crm ai analysis all" on public.ai_analysis;
drop policy if exists "authenticated ai analysis all" on public.ai_analysis;
create policy "authenticated ai analysis all" on public.ai_analysis
for all to authenticated
using (exists (select 1 from public.customers where id = customer_id))
with check (exists (select 1 from public.customers where id = customer_id));

notify pgrst, 'reload schema';

-- 执行结果应返回 7 张表，全部为 RLS enabled。
select
  t.table_name,
  case when c.relrowsecurity then 'RLS enabled' else 'RLS disabled' end as rls_status
from information_schema.tables t
join pg_catalog.pg_class c on c.relname = t.table_name
join pg_catalog.pg_namespace n on n.oid = c.relnamespace and n.nspname = t.table_schema
where t.table_schema = 'public'
  and t.table_name in (
    'roles', 'users', 'customers', 'follow_records',
    'customer_notes', 'operation_logs', 'ai_analysis'
  )
order by t.table_name;

-- 动态权限系统：权限定义与角色授权不再写死在前端代码中。
create table if not exists public.permissions (
  id text primary key,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id text not null references public.roles(id) on update cascade on delete cascade,
  permission_id text not null references public.permissions(id) on update cascade on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create index if not exists role_permissions_permission_id_idx on public.role_permissions(permission_id);

drop trigger if exists permissions_set_updated_at on public.permissions;
create trigger permissions_set_updated_at before update on public.permissions
for each row execute function public.set_updated_at();

insert into public.permissions (id, name, description) values
  ('customer.view', '查看客户', '查看权限范围内的客户及客户详情'),
  ('customer.edit', '编辑客户', '新增、编辑和删除权限范围内的客户'),
  ('customer.assign', '分配客户', '转移客户及更换客户负责人'),
  ('followup.create', '创建跟进', '提交客户跟进记录'),
  ('followup.view', '查看跟进', '查看跟进记录和漏跟提醒'),
  ('sales.report', '销售分析', '查看老板看板与销售分析'),
  ('employee.manage', '员工管理', '新增、停用、删除员工及重置密码'),
  ('permission.manage', '权限管理', '维护权限并给角色授权')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  updated_at = now();

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r cross join public.permissions p
where r.id in ('admin', 'boss')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id) values
  ('manager', 'customer.view'), ('manager', 'customer.edit'), ('manager', 'customer.assign'),
  ('manager', 'followup.create'), ('manager', 'followup.view'), ('manager', 'sales.report'),
  ('sales', 'customer.view'), ('sales', 'customer.edit'),
  ('sales', 'followup.create'), ('sales', 'followup.view')
on conflict do nothing;

grant select on public.permissions, public.role_permissions to authenticated;
revoke all on public.permissions, public.role_permissions from anon;

alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists "authenticated read permissions" on public.permissions;
create policy "authenticated read permissions" on public.permissions
for select to authenticated using (true);

drop policy if exists "authenticated read role permissions" on public.role_permissions;
create policy "authenticated read role permissions" on public.role_permissions
for select to authenticated using (true);

create or replace function public.has_crm_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    join public.role_permissions rp on rp.role_id = u.role_id
    where u.id = auth.uid()
      and u.is_active = true
      and rp.permission_id = required_permission
  )
$$;

grant execute on function public.has_crm_permission(text) to authenticated;

drop policy if exists "authenticated read users" on public.users;
create policy "authenticated read users" on public.users
for select to authenticated
using (id = auth.uid() or public.has_crm_permission('employee.manage') or public.has_crm_permission('permission.manage'));

drop policy if exists "authenticated read customers" on public.customers;
drop policy if exists "authenticated insert customers" on public.customers;
drop policy if exists "authenticated update customers" on public.customers;
drop policy if exists "authenticated delete customers" on public.customers;
create policy "authenticated read customers" on public.customers
for select to authenticated using (public.has_crm_permission('customer.view'));
create policy "authenticated insert customers" on public.customers
for insert to authenticated with check (public.has_crm_permission('customer.edit'));
create policy "authenticated update customers" on public.customers
for update to authenticated using (public.has_crm_permission('customer.edit'))
with check (public.has_crm_permission('customer.edit'));
create policy "authenticated delete customers" on public.customers
for delete to authenticated using (public.has_crm_permission('customer.edit'));

drop policy if exists "authenticated follow records all" on public.follow_records;
drop policy if exists "authenticated read follow records" on public.follow_records;
drop policy if exists "authenticated create follow records" on public.follow_records;
create policy "authenticated read follow records" on public.follow_records
for select to authenticated using (public.has_crm_permission('followup.view'));
create policy "authenticated create follow records" on public.follow_records
for insert to authenticated with check (public.has_crm_permission('followup.create'));

drop policy if exists "authenticated customer notes all" on public.customer_notes;
drop policy if exists "authenticated read customer notes" on public.customer_notes;
drop policy if exists "authenticated write customer notes" on public.customer_notes;
create policy "authenticated read customer notes" on public.customer_notes
for select to authenticated using (public.has_crm_permission('customer.view'));
create policy "authenticated write customer notes" on public.customer_notes
for all to authenticated using (public.has_crm_permission('customer.edit'))
with check (public.has_crm_permission('customer.edit'));

drop policy if exists "authenticated operation logs all" on public.operation_logs;
drop policy if exists "authenticated read operation logs" on public.operation_logs;
drop policy if exists "authenticated insert operation logs" on public.operation_logs;
drop policy if exists "authenticated delete operation logs" on public.operation_logs;
create policy "authenticated read operation logs" on public.operation_logs
for select to authenticated
using (public.has_crm_permission('customer.view') or public.has_crm_permission('followup.view'));
create policy "authenticated insert operation logs" on public.operation_logs
for insert to authenticated
with check (public.has_crm_permission('customer.edit') or public.has_crm_permission('customer.assign') or public.has_crm_permission('followup.create'));
create policy "authenticated delete operation logs" on public.operation_logs
for delete to authenticated using (public.has_crm_permission('permission.manage'));

drop policy if exists "authenticated ai analysis all" on public.ai_analysis;
drop policy if exists "authenticated read ai analysis" on public.ai_analysis;
drop policy if exists "authenticated write ai analysis" on public.ai_analysis;
create policy "authenticated read ai analysis" on public.ai_analysis
for select to authenticated using (public.has_crm_permission('customer.view'));
create policy "authenticated write ai analysis" on public.ai_analysis
for insert to authenticated with check (public.has_crm_permission('customer.edit'));

notify pgrst, 'reload schema';
