-- 修复 admin / 123456 用户名登录
-- 可直接在 Supabase SQL Editor 执行

create extension if not exists pgcrypto;

alter table public.roles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.roles alter column permissions set default '{}'::jsonb;

alter table public.users add column if not exists password_hash text;
alter table public.users add column if not exists username text;
alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists role_id text not null default 'sales';
alter table public.users add column if not exists team_name text not null default '未分组';
alter table public.users add column if not exists is_active boolean not null default true;
alter table public.users add column if not exists created_at timestamptz not null default now();
alter table public.users add column if not exists updated_at timestamptz not null default now();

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

insert into public.roles (id, name)
values ('admin', '管理员')
on conflict (id) do update set name = excluded.name;

-- admin 存在时重置密码；不存在时创建 admin。
insert into public.users (
  id, username, display_name, role_id, team_name, is_active, password_hash
)
values (
  gen_random_uuid(),
  'admin',
  '管理员',
  'admin',
  '管理层',
  true,
  crypt('123456', gen_salt('bf', 12))
)
on conflict (username) do update
set
  display_name = '管理员',
  role_id = 'admin',
  team_name = '管理层',
  is_active = true,
  password_hash = crypt('123456', gen_salt('bf', 12)),
  updated_at = now();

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
    and employee.password_hash is not null
    and employee.password_hash = crypt(login_password, employee.password_hash)
  limit 1
$$;

revoke all on function public.authenticate_crm_user(text, text) from public, anon, authenticated;
grant execute on function public.authenticate_crm_user(text, text) to service_role;

notify pgrst, 'reload schema';

-- 验证 admin 是否存在 bcrypt 密码。
select
  id,
  username,
  display_name,
  role_id,
  is_active,
  password_hash is not null as has_password_hash,
  left(password_hash, 4) as hash_prefix,
  length(password_hash) as hash_length
from public.users
where lower(username) = 'admin';

-- 应返回一行 admin。
select * from public.authenticate_crm_user('admin', '123456');
