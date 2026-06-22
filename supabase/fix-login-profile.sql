-- 登录认证成功后，CRM 需要使用当前 Auth UID 读取 public.users 员工资料。
-- 直接复制到 Supabase SQL Editor 执行。

grant usage on schema public to authenticated;
grant select on table public.users to authenticated;

alter table public.users enable row level security;

drop policy if exists "authenticated users read own profile" on public.users;
create policy "authenticated users read own profile"
on public.users
for select
to authenticated
using (id = auth.uid());

-- 确认指定 UID 的员工资料存在且启用。
select id, username, display_name, role_id, is_active
from public.users
where id = '62e99bb9-6f15-40a5-98f6-e22797712224'::uuid;
