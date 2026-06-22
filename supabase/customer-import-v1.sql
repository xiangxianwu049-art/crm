-- 盈川 CRM：客户导入功能第一版
-- 可重复整段执行。
-- 当前 CRM 的导入 API 使用 service_role，service_role 自动绕过 RLS。
-- authenticated 策略仅允许拥有 customer.import 权限的 Supabase Auth 用户访问。

-- 1. 先补齐项目现有权限体系使用的权限检查函数。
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

revoke all on function public.has_crm_permission(text) from public, anon;
grant execute on function public.has_crm_permission(text) to authenticated, service_role;

-- 2. 创建导入批次与错误详情表。
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  total_count integer not null default 0,
  success_count integer not null default 0,
  duplicate_count integer not null default 0,
  error_count integer not null default 0,
  skipped_count integer not null default 0,
  operator text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.import_errors (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  row_number integer not null,
  phone text,
  reason text not null,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. 创建索引。
create index if not exists import_batches_created_at_idx
  on public.import_batches(created_at desc);

create index if not exists import_batches_operator_created_at_idx
  on public.import_batches(operator, created_at desc);

create index if not exists import_errors_batch_id_idx
  on public.import_errors(batch_id);

create index if not exists import_errors_batch_row_idx
  on public.import_errors(batch_id, row_number);

-- 补齐客户导入权限，并授权 admin、manager，以及存在时的 boss。
insert into public.permissions (id, name, description)
values ('customer.import', '导入客户', '通过 Excel 或 CSV 批量导入客户')
on conflict (id) do update
set name = excluded.name,
    description = excluded.description,
    updated_at = now();

insert into public.role_permissions (role_id, permission_id)
select role_id, 'customer.import'
from (values ('admin'), ('manager'), ('boss')) as requested_roles(role_id)
where exists (
  select 1 from public.roles r where r.id = requested_roles.role_id
)
on conflict (role_id, permission_id) do nothing;

grant select, insert on public.import_batches, public.import_errors to authenticated;
grant select, insert, update, delete on public.import_batches, public.import_errors to service_role;
revoke all on public.import_batches, public.import_errors from anon;

-- 4. 启用 RLS。
alter table public.import_batches enable row level security;
alter table public.import_errors enable row level security;

-- 5. 创建策略。
drop policy if exists "authenticated read import batches" on public.import_batches;
drop policy if exists "authenticated insert import batches" on public.import_batches;
drop policy if exists "authenticated read import errors" on public.import_errors;
drop policy if exists "authenticated insert import errors" on public.import_errors;

create policy "authenticated read import batches"
on public.import_batches
for select
to authenticated
using (public.has_crm_permission('customer.import'::text));

create policy "authenticated insert import batches"
on public.import_batches
for insert
to authenticated
with check (public.has_crm_permission('customer.import'::text));

create policy "authenticated read import errors"
on public.import_errors
for select
to authenticated
using (public.has_crm_permission('customer.import'::text));

create policy "authenticated insert import errors"
on public.import_errors
for insert
to authenticated
with check (public.has_crm_permission('customer.import'::text));

-- 6. 刷新 PostgREST schema cache。
notify pgrst, 'reload schema';
