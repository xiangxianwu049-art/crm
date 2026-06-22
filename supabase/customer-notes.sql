-- 创建 CRM 客户备注表。
-- 可直接在 Supabase SQL Editor 执行，可重复执行，不删除现有数据。

create table if not exists public.customer_notes (
  customer_id text primary key references public.customers(id) on delete cascade,
  content text not null default '',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customer_notes add column if not exists content text not null default '';
alter table public.customer_notes add column if not exists updated_by text;
alter table public.customer_notes add column if not exists created_at timestamptz not null default now();
alter table public.customer_notes add column if not exists updated_at timestamptz not null default now();

create index if not exists customer_notes_updated_at_idx
on public.customer_notes(updated_at desc);

create or replace function public.set_customer_notes_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customer_notes_set_updated_at on public.customer_notes;
create trigger customer_notes_set_updated_at
before update on public.customer_notes
for each row execute function public.set_customer_notes_updated_at();

-- 客户备注通过 CRM 服务端接口访问，浏览器不能直接绕过客户权限。
alter table public.customer_notes enable row level security;
revoke all on public.customer_notes from anon, authenticated;

notify pgrst, 'reload schema';

select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name = 'customer_notes';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'customer_notes'
order by ordinal_position;
