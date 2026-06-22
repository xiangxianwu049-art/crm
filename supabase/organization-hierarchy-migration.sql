-- CRM 员工直属上下级关系迁移
-- 可直接在 Supabase SQL Editor 重复执行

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
where role_id = 'admin';

-- 销售主管默认直属管理员 admin。
update public.users
set manager_username = 'admin',
    updated_at = now()
where role_id = 'manager'
  and username <> 'admin'
  and exists (
    select 1
    from public.users administrator
    where administrator.username = 'admin'
      and administrator.role_id = 'admin'
      and administrator.is_active = true
  );

-- 销售员优先归属 zhouming；不存在时归属 manager01；再不存在时归属 admin。
with preferred_manager as (
  select username
  from public.users
  where is_active = true
    and (
      (username = 'zhouming' and role_id = 'manager')
      or (username = 'manager01' and role_id = 'manager')
      or (username = 'admin' and role_id = 'admin')
    )
  order by case username
    when 'zhouming' then 1
    when 'manager01' then 2
    when 'admin' then 3
    else 4
  end
  limit 1
)
update public.users employee
set manager_username = preferred_manager.username,
    updated_at = now()
from preferred_manager
where employee.role_id = 'sales'
  and (
    employee.manager_username is null
    or employee.username in ('sales01', 'sales02', 'xiaozhou', '小周')
    or not exists (
      select 1
      from public.users current_manager
      where current_manager.username = employee.manager_username
        and current_manager.role_id in ('manager', 'admin')
        and current_manager.is_active = true
    )
  );

-- 清理无效直属主管。
update public.users employee
set manager_username = null,
    updated_at = now()
where employee.manager_username is not null
  and (
    employee.manager_username = employee.username
    or not exists (
      select 1
      from public.users manager
      where manager.username = employee.manager_username
    )
  );

-- 增加自关联外键，用户名变更时同步，主管删除时清空直属关系。
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_manager_username_fkey'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_manager_username_fkey
      foreign key (manager_username)
      references public.users(username)
      on update cascade
      on delete set null;
  end if;
end
$$;

notify pgrst, 'reload schema';

-- 验证组织架构。
select
  employee.username,
  employee.display_name,
  employee.role_id,
  employee.team_name,
  employee.manager_username,
  manager.display_name as manager_display_name
from public.users employee
left join public.users manager
  on manager.username = employee.manager_username
order by employee.role_id, employee.username;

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
