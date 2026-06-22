-- 修复业务员客户录入、负责人和业务日志权限
-- 当前 CRM 使用自定义 HttpOnly Cookie 会话，客户写入由 Next.js 服务端接口完成。
-- 服务端使用 service_role 访问数据库，并在接口中强制校验当前用户和负责人。

-- 1. 补齐并统一 customers 字段
alter table public.customers add column if not exists owner text;
alter table public.customers add column if not exists pool text not null default 'publicPool';
alter table public.customers add column if not exists stage text not null default '新线索';
alter table public.customers add column if not exists created_at timestamptz not null default now();
alter table public.customers add column if not exists updated_at timestamptz not null default now();

-- 管理员未指定负责人时允许 owner 为 null。
alter table public.customers alter column owner drop not null;
alter table public.customers alter column owner drop default;
alter table public.customers alter column pool set default 'publicPool';
alter table public.customers alter column stage set default '新线索';

-- 修复历史异常负责人。
update public.customers
set owner = null, pool = 'publicPool'
where owner is null
   or trim(owner) = ''
   or lower(trim(owner)) = 'null'
   or trim(owner) = '未分配';

update public.customers
set stage = '新线索'
where stage is null or trim(stage) = '';

update public.customers
set pool = case when owner is null then 'publicPool' else 'mine' end
where pool is null or trim(pool) = '';

-- 2. 补齐跟进和日志字段
alter table public.follow_records add column if not exists created_at timestamptz not null default now();
alter table public.follow_records add column if not exists updated_at timestamptz not null default now();
alter table public.operation_logs add column if not exists created_at timestamptz not null default now();
alter table public.operation_logs add column if not exists updated_at timestamptz not null default now();

-- 3. 浏览器匿名客户端不再直接写业务表；所有写入均通过受 Cookie 会话保护的服务端接口。
-- service_role 自动绕过 RLS。关闭 anon 权限可防止绕过服务端负责人校验。
alter table public.customers enable row level security;
alter table public.follow_records enable row level security;
alter table public.operation_logs enable row level security;

revoke insert, update, delete on public.customers from anon;
revoke insert, update, delete on public.follow_records from anon;
revoke insert, update, delete on public.operation_logs from anon;

-- 移除可能遗留的匿名宽松策略。业务员权限由 /api/customers、
-- /api/follow-records 和 /api/operation-logs 根据 CRM Cookie 会话执行。
drop policy if exists "anon customers all" on public.customers;
drop policy if exists "anon follow records all" on public.follow_records;
drop policy if exists "anon operation logs all" on public.operation_logs;

notify pgrst, 'reload schema';

-- 4. 验证字段
select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'customers'
  and column_name in ('owner', 'pool', 'stage', 'created_at', 'updated_at')
order by column_name;

-- 检查异常负责人，结果应为 0。
select count(*) as invalid_owner_count
from public.customers
where lower(coalesce(trim(owner), '')) = 'null';
