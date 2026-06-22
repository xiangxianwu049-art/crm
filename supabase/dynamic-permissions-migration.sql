-- 盈川 CRM 用户名登录、员工角色和动态权限迁移
-- 密码使用 PostgreSQL pgcrypto 的 bcrypt 算法保存到 password_hash
-- 可直接在 Supabase SQL Editor 重复执行

create extension if not exists pgcrypto;

-- 1. 补齐角色与员工字段
alter table public.roles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.roles alter column permissions set default '{}'::jsonb;
alter table public.roles add column if not exists created_at timestamptz not null default now();
alter table public.roles add column if not exists updated_at timestamptz not null default now();

alter table public.users add column if not exists username text;
alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists role_id text not null default 'sales';
alter table public.users add column if not exists team_name text not null default '未分组';
alter table public.users add column if not exists is_active boolean not null default true;
alter table public.users add column if not exists password_hash text;
alter table public.users add column if not exists created_at timestamptz not null default now();
alter table public.users add column if not exists updated_at timestamptz not null default now();

-- 旧 password 字段不再参与登录；若存在则允许为空，避免新增员工时被旧字段阻塞
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'password'
  ) then
    execute 'alter table public.users alter column password drop not null';
  end if;
end
$$;

create unique index if not exists users_username_uidx on public.users(username);
create index if not exists users_role_id_idx on public.users(role_id);

-- 2. 权限表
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

-- 3. 默认角色
insert into public.roles (id, name)
values ('admin', '管理员'), ('manager', '销售主管'), ('sales', '销售员')
on conflict (id) do update set name = excluded.name, updated_at = now();

-- 4. 默认权限
insert into public.permissions (id, name, description)
values
  ('customer.view', '客户查看', '查看客户列表和客户详情'),
  ('customer.edit', '客户编辑', '新增和编辑客户资料'),
  ('customer.delete', '客户删除', '删除客户'),
  ('customer.assign', '客户分配', '转移客户和更换负责人'),
  ('public.pool', '公共池', '查看并分配公共池客户'),
  ('followup.create', '创建跟进', '创建客户跟进记录'),
  ('followup.view', '查看跟进', '查看跟进记录和漏跟提醒'),
  ('employee.manage', '员工管理', '新增、停用、删除员工和重置密码'),
  ('permission.manage', '权限管理', '管理权限并为角色授权'),
  ('product.manage', '产品管理', '查看和管理产品'),
  ('sales.report', '销售分析', '查看老板看板和销售分析')
on conflict (id) do update
set name = excluded.name, description = excluded.description, updated_at = now();

-- 5. 默认角色权限
delete from public.role_permissions where role_id in ('admin', 'manager', 'sales');
insert into public.role_permissions (role_id, permission_id) select 'admin', id from public.permissions;
insert into public.role_permissions (role_id, permission_id)
values
  ('manager', 'customer.view'), ('manager', 'customer.edit'), ('manager', 'customer.assign'),
  ('manager', 'public.pool'), ('manager', 'followup.create'), ('manager', 'followup.view'),
  ('manager', 'sales.report'),
  ('sales', 'customer.view'), ('sales', 'customer.edit'),
  ('sales', 'followup.create'), ('sales', 'followup.view');

-- 6. bcrypt 密码函数，仅服务端 service_role 可调用
create or replace function public.hash_crm_password(raw_password text)
returns text
language sql
security definer
set search_path = public, extensions
as $$
  select crypt(raw_password, gen_salt('bf', 12))
$$;

create or replace function public.authenticate_crm_user(login_username text, login_password text)
returns table (id uuid, username text, display_name text, role_id text)
language sql
security definer
set search_path = public, extensions
as $$
  select employee.id, employee.username, employee.display_name, employee.role_id
  from public.users employee
  where lower(employee.username) = lower(trim(login_username))
    and employee.is_active = true
    and employee.password_hash = crypt(login_password, employee.password_hash)
  limit 1
$$;

revoke all on function public.hash_crm_password(text) from public, anon, authenticated;
revoke all on function public.authenticate_crm_user(text, text) from public, anon, authenticated;
grant execute on function public.hash_crm_password(text) to service_role;
grant execute on function public.authenticate_crm_user(text, text) to service_role;

-- 7. 默认测试账号，密码均为 123456
insert into public.users (id, username, display_name, role_id, team_name, is_active, password_hash)
values
  (gen_random_uuid(), 'admin', '管理员', 'admin', '管理层', true, crypt('123456', gen_salt('bf', 12))),
  (gen_random_uuid(), 'manager01', '销售主管', 'manager', '销售一部', true, crypt('123456', gen_salt('bf', 12))),
  (gen_random_uuid(), 'sales01', '销售1', 'sales', '销售一部', true, crypt('123456', gen_salt('bf', 12)))
on conflict (username) do update
set
  display_name = excluded.display_name,
  role_id = excluded.role_id,
  team_name = excluded.team_name,
  is_active = true,
  password_hash = excluded.password_hash,
  updated_at = now();

notify pgrst, 'reload schema';

-- 8. 验证
select id, username, display_name, role_id, team_name, is_active from public.users order by username;
select id, name from public.roles order by id;
select id, name from public.permissions order by id;
select role_id, permission_id from public.role_permissions order by role_id, permission_id;
