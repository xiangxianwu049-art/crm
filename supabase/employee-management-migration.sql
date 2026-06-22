-- 员工管理、用户名登录和角色菜单权限迁移
-- 密码由 Supabase Auth 保存；public.users.password 不保存明文密码。

alter table public.users
  add column if not exists password text not null default 'SUPABASE_AUTH';

alter table public.users
  add column if not exists auth_email text;

create unique index if not exists users_username_uidx
  on public.users(username);

create unique index if not exists users_auth_email_uidx
  on public.users(auth_email)
  where auth_email is not null;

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

insert into public.roles (id, name, permissions)
values
  (
    'admin',
    '管理员',
    '{"menus":["my-customers","important-customers","open-sea-customers","public-pool","dashboard","customers-manage","follow-ups","sales-analysis","employees","products","knowledge","permissions"]}'::jsonb
  ),
  (
    'manager',
    '销售主管',
    '{"menus":["my-customers","important-customers","public-pool","customers-manage","follow-ups","sales-analysis"]}'::jsonb
  ),
  (
    'sales',
    '销售员',
    '{"menus":["my-customers","important-customers","follow-ups"]}'::jsonb
  )
on conflict (id) do update
set
  name = excluded.name,
  permissions = excluded.permissions,
  updated_at = now();

grant usage on schema public to authenticated;
grant select on public.roles, public.users to authenticated;

alter table public.roles enable row level security;
alter table public.users enable row level security;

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

notify pgrst, 'reload schema';

select id, name, permissions
from public.roles
where id in ('admin', 'manager', 'sales')
order by id;
