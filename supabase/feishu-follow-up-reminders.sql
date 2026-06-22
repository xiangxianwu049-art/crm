-- 飞书跟进提醒字段迁移。兼容当前 customers / follow_records 结构，不删除任何数据。

alter table public.customers
  add column if not exists last_follow_at timestamptz,
  add column if not exists next_follow_at text,
  add column if not exists last_follow_summary text;

alter table public.follow_records
  add column if not exists customer_name text,
  add column if not exists operator text,
  add column if not exists method text,
  add column if not exists result text,
  add column if not exists content text,
  add column if not exists tags text[] not null default '{}'::text[],
  add column if not exists next_follow_at text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.follow_records record
set
  customer_name = coalesce(record.customer_name, customer.name, ''),
  operator = coalesce(record.operator, record.user_name, ''),
  method = coalesce(record.method, record.action, '电话'),
  result = coalesce(record.result, record.action, '跟进记录'),
  content = coalesce(record.content, record.note, '')
from public.customers customer
where customer.id = record.customer_id
  and (
    record.customer_name is null
    or record.operator is null
    or record.method is null
    or record.result is null
    or record.content is null
  );

update public.customers customer
set
  last_follow_at = latest.created_at,
  last_follow_summary = coalesce(latest.content, latest.note)
from (
  select distinct on (customer_id)
    customer_id,
    created_at,
    content,
    note
  from public.follow_records
  order by customer_id, created_at desc
) latest
where customer.id = latest.customer_id
  and customer.last_follow_at is null;

create index if not exists customers_last_follow_at_idx
  on public.customers(last_follow_at desc);

create index if not exists customers_next_follow_at_idx
  on public.customers(next_follow_at);

create index if not exists follow_records_customer_created_idx
  on public.follow_records(customer_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists follow_records_set_updated_at on public.follow_records;
create trigger follow_records_set_updated_at
before update on public.follow_records
for each row execute function public.set_updated_at();

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';

select
  table_name,
  column_name,
  data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('customers', 'follow_records')
  and column_name in (
    'last_follow_at',
    'next_follow_at',
    'last_follow_summary',
    'id',
    'customer_id',
    'customer_name',
    'operator',
    'method',
    'result',
    'content',
    'tags',
    'created_at',
    'updated_at'
  )
order by table_name, ordinal_position;
