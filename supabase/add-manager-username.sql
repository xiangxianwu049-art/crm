-- CRM 员工直属主管字段修复
-- 不删除 public.users 中的任何数据，可直接在 Supabase SQL Editor 重复执行

alter table public.users
add column if not exists manager_username text;

create unique index if not exists users_username_uidx
on public.users(username);

create index if not exists users_manager_username_idx
on public.users(manager_username);

-- 管理员没有直属主管。
update public.users
set manager_username = null,
    updated_at = now()
where username = 'admin'
   or role_id = 'admin';

-- manager01 直属 admin。
update public.users
set manager_username = 'admin',
    updated_at = now()
where username = 'manager01'
  and role_id = 'manager'
  and exists (
    select 1
    from public.users administrator
    where administrator.username = 'admin'
      and administrator.role_id = 'admin'
  );

-- zhouming 如果是主管，则直属 admin。
update public.users
set manager_username = 'admin',
    updated_at = now()
where username = 'zhouming'
  and role_id = 'manager'
  and exists (
    select 1
    from public.users administrator
    where administrator.username = 'admin'
      and administrator.role_id = 'admin'
  );

-- sales01、sales02 默认直属 manager01。
update public.users
set manager_username = 'manager01',
    updated_at = now()
where username in ('sales01', 'sales02')
  and role_id = 'sales'
  and exists (
    select 1
    from public.users manager
    where manager.username = 'manager01'
      and manager.role_id = 'manager'
  );

-- 小周、xiaozhou 或销售角色的 zhouming，优先直属 manager01；
-- manager01 不存在时直属一个有效销售主管，最后才使用 admin。
with preferred_manager as (
  select username
  from public.users
  where is_active = true
    and role_id in ('manager', 'admin')
  order by
    case
      when username = 'manager01' and role_id = 'manager' then 1
      when role_id = 'manager' then 2
      when username = 'admin' then 3
      else 4
    end,
    username
  limit 1
)
update public.users employee
set manager_username = preferred_manager.username,
    updated_at = now()
from preferred_manager
where employee.role_id = 'sales'
  and (
    employee.username in ('xiaozhou', '小周', 'zhouming')
    or employee.display_name = '小周'
  );

-- 其他尚未设置直属主管的销售员，优先分配给 manager01。
with preferred_manager as (
  select username
  from public.users
  where is_active = true
    and role_id in ('manager', 'admin')
  order by
    case
      when username = 'manager01' and role_id = 'manager' then 1
      when role_id = 'manager' then 2
      when username = 'admin' then 3
      else 4
    end,
    username
  limit 1
)
update public.users employee
set manager_username = preferred_manager.username,
    updated_at = now()
from preferred_manager
where employee.role_id = 'sales'
  and employee.manager_username is null;

-- 其他销售主管默认直属 admin。
update public.users
set manager_username = 'admin',
    updated_at = now()
where role_id = 'manager'
  and manager_username is null
  and exists (
    select 1
    from public.users administrator
    where administrator.username = 'admin'
      and administrator.role_id = 'admin'
  );

-- 主管可访问员工管理，但员工列表仍由 API 限制为本人和直属下属。
insert into public.permissions (id, name, description)
values ('employee.manage', '员工管理', '查看和管理授权范围内员工')
on conflict (id) do update
set name = excluded.name,
    description = excluded.description;

insert into public.role_permissions (role_id, permission_id)
values ('manager', 'employee.manage')
on conflict (role_id, permission_id) do nothing;

notify pgrst, 'reload schema';

-- 验证字段。
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'users'
  and column_name = 'manager_username';

-- 验证组织架构。
select
  username,
  display_name,
  role_id,
  team_name,
  manager_username,
  is_active
from public.users
order by role_id, username;

-- 验证直属下属。
select
  manager.username as manager_username,
  manager.display_name as manager_name,
  employee.username as employee_username,
  employee.display_name as employee_name,
  employee.role_id,
  employee.team_name
from public.users manager
join public.users employee
  on employee.manager_username = manager.username
order by manager.username, employee.username;
