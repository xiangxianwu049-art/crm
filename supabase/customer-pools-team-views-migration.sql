-- CRM 客户池、再分配池和主管团队视角迁移
-- 可直接在 Supabase SQL Editor 重复执行

create extension if not exists pgcrypto;

insert into public.roles (id, name)
values ('admin', '管理员'), ('manager', '销售主管'), ('sales', '销售员')
on conflict (id) do update set name = excluded.name;

create unique index if not exists users_username_uidx on public.users(username);

insert into public.users (id, username, display_name, role_id, team_name, is_active, password_hash)
values
  (gen_random_uuid(), 'manager01', '销售主管', 'manager', '销售一部', true, crypt('123456', gen_salt('bf', 12))),
  (gen_random_uuid(), 'sales01', '销售1', 'sales', '销售一部', true, crypt('123456', gen_salt('bf', 12))),
  (gen_random_uuid(), 'sales02', '销售2', 'sales', '销售一部', true, crypt('123456', gen_salt('bf', 12)))
on conflict (username) do update
set role_id = excluded.role_id, team_name = excluded.team_name, is_active = true, updated_at = now();

insert into public.permissions (id, name, description)
values
  ('customer.view', '客户查看', '查看本人及授权范围客户'),
  ('customer.edit', '客户编辑', '录入和编辑客户资料'),
  ('customer.assign', '客户分配', '管理再分配池和团队客户分配'),
  ('followup.view', '查看跟进', '查看授权范围跟进记录'),
  ('followup.create', '创建跟进', '新增客户跟进记录')
on conflict (id) do update set name = excluded.name, description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
values
  ('manager', 'customer.view'), ('manager', 'customer.edit'), ('manager', 'customer.assign'),
  ('manager', 'followup.view'), ('manager', 'followup.create'),
  ('sales', 'customer.view'), ('sales', 'customer.edit'),
  ('sales', 'followup.view'), ('sales', 'followup.create')
on conflict (role_id, permission_id) do nothing;

insert into public.role_permissions (role_id, permission_id)
select 'admin', id from public.permissions
on conflict (role_id, permission_id) do nothing;

alter table public.customers add column if not exists owner text;
alter table public.customers add column if not exists owner_id text;
alter table public.customers add column if not exists team_name text;
alter table public.customers add column if not exists pool text not null default 'publicPool';
alter table public.customers add column if not exists level text not null default 'B';
alter table public.customers add column if not exists stage text not null default '新线索';
alter table public.customers add column if not exists reassign_reason text;
alter table public.customers add column if not exists created_by text;
alter table public.customers add column if not exists created_at timestamptz not null default now();
alter table public.customers add column if not exists updated_at timestamptz not null default now();

alter table public.customers alter column owner drop not null;
alter table public.customers alter column owner drop default;

-- 移除旧版仅允许四种客户池的 CHECK 约束，再增加包含 reassign 的约束。
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'customers'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%pool%'
  loop
    execute format('alter table public.customers drop constraint if exists %I', constraint_name);
  end loop;
end
$$;

alter table public.customers
  add constraint customers_pool_check
  check (pool in ('mine', 'important', 'openSea', 'publicPool', 'reassign'));

create index if not exists customers_owner_idx on public.customers(owner);
create index if not exists customers_owner_id_idx on public.customers(owner_id);
create index if not exists customers_team_pool_idx on public.customers(team_name, pool);
create index if not exists customers_pool_updated_idx on public.customers(pool, updated_at desc);

-- 浏览器不可绕过服务端团队权限校验直接修改客户。
alter table public.customers enable row level security;
revoke insert, update, delete on public.customers from anon, authenticated;

create or replace function public.set_customer_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
before update on public.customers
for each row execute function public.set_customer_updated_at();

-- 将历史显示姓名负责人转换为稳定 username，并补齐负责人 ID 与团队。
update public.customers customer
set
  owner = employee.username,
  owner_id = employee.id::text,
  team_name = coalesce(customer.team_name, employee.team_name)
from public.users employee
where customer.owner in (employee.username, employee.display_name);

-- 已分配客户但负责人不存在或已停用时，自动进入再分配池。
update public.customers customer
set
  owner = null,
  owner_id = null,
  pool = 'reassign',
  reassign_reason = coalesce(customer.reassign_reason, '负责人不存在或账号已停用'),
  updated_at = now()
where customer.pool in ('mine', 'important')
  and not exists (
    select 1
    from public.users employee
    where employee.is_active = true
      and employee.username = customer.owner
  );

update public.customers
set
  owner = null,
  owner_id = null,
  pool = 'reassign',
  reassign_reason = coalesce(reassign_reason, '待主管分配'),
  updated_at = now()
where pool = 'reassign'
   or (
     pool in ('mine', 'important')
     and lower(coalesce(trim(owner), '')) in ('', 'null', '未分配')
   );

notify pgrst, 'reload schema';

-- 验证字段和客户池数据。
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'customers'
  and column_name in (
    'owner', 'owner_id', 'team_name', 'pool', 'level', 'stage',
    'reassign_reason', 'created_by', 'created_at', 'updated_at'
  )
order by column_name;

select pool, team_name, count(*) as customer_count
from public.customers
group by pool, team_name
order by pool, team_name;

select username, display_name, role_id, team_name, is_active
from public.users
where username in ('manager01', 'sales01', 'sales02')
order by username;

select role_id, permission_id
from public.role_permissions
where role_id in ('admin', 'manager', 'sales')
  and permission_id in ('customer.view', 'customer.edit', 'customer.assign', 'followup.view', 'followup.create')
order by role_id, permission_id;
