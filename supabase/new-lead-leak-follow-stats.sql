-- 盈川 CRM：新数据漏跟统计完整迁移
-- 可重复执行，不删除已有客户或跟进记录。

alter table public.customers
  add column if not exists lead_created_at timestamptz,
  add column if not exists first_contacted_at timestamptz,
  add column if not exists effective_contact_at timestamptz,
  add column if not exists lead_follow_status text,
  add column if not exists no_need_full_follow boolean default false,
  add column if not exists no_need_reason text,
  add column if not exists change_owner_suggested_at timestamptz,
  add column if not exists change_owner_reason text,
  add column if not exists last_follow_at timestamptz,
  add column if not exists last_follow_summary text;

-- next_follow_at 统一为 timestamptz；旧文本中的合法时间会被保留，非法值转为空。
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'customers' and column_name = 'next_follow_at'
  ) then
    alter table public.customers add column next_follow_at timestamptz;
  elsif exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'customers'
      and column_name = 'next_follow_at' and data_type <> 'timestamp with time zone'
  ) then
    alter table public.customers add column if not exists next_follow_at_new timestamptz;
    update public.customers
    set next_follow_at_new = case
      when next_follow_at is null or btrim(next_follow_at::text) = '' then null
      when next_follow_at::text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then next_follow_at::timestamptz
      else null
    end;
    alter table public.customers drop column next_follow_at;
    alter table public.customers rename column next_follow_at_new to next_follow_at;
  end if;
end $$;

alter table public.customers
  alter column lead_created_at set default now(),
  alter column lead_follow_status set default 'new',
  alter column no_need_full_follow set default false;

update public.customers
set
  lead_created_at = coalesce(lead_created_at, created_at, now()),
  lead_follow_status = coalesce(lead_follow_status, 'new'),
  no_need_full_follow = coalesce(no_need_full_follow, false)
where lead_created_at is null
   or lead_follow_status is null
   or no_need_full_follow is null;

alter table public.follow_records
  add column if not exists customer_name text,
  add column if not exists operator text,
  add column if not exists method text,
  add column if not exists result text,
  add column if not exists content text,
  add column if not exists is_effective_contact boolean default false,
  add column if not exists is_invalid_contact boolean default false,
  add column if not exists no_need_full_follow boolean default false,
  add column if not exists no_need_reason text,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

-- follow_records.tags 统一为 jsonb。
do $$
declare
  current_type text;
begin
  select data_type into current_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'follow_records' and column_name = 'tags';

  if current_type is null then
    alter table public.follow_records add column tags jsonb default '[]'::jsonb;
  elsif current_type <> 'jsonb' then
    alter table public.follow_records alter column tags drop default;
    alter table public.follow_records
      alter column tags type jsonb using coalesce(to_jsonb(tags), '[]'::jsonb);
  end if;
end $$;

alter table public.follow_records
  alter column tags set default '[]'::jsonb,
  alter column is_effective_contact set default false,
  alter column is_invalid_contact set default false,
  alter column no_need_full_follow set default false;

-- follow_records.next_follow_at 统一为 timestamptz。
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'follow_records' and column_name = 'next_follow_at'
  ) then
    alter table public.follow_records add column next_follow_at timestamptz;
  elsif exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'follow_records'
      and column_name = 'next_follow_at' and data_type <> 'timestamp with time zone'
  ) then
    alter table public.follow_records add column if not exists next_follow_at_new timestamptz;
    update public.follow_records
    set next_follow_at_new = case
      when next_follow_at is null or btrim(next_follow_at::text) = '' then null
      when next_follow_at::text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then next_follow_at::timestamptz
      else null
    end;
    alter table public.follow_records drop column next_follow_at;
    alter table public.follow_records rename column next_follow_at_new to next_follow_at;
  end if;
end $$;

update public.follow_records record
set
  customer_name = coalesce(record.customer_name, customer.name, ''),
  operator = coalesce(record.operator, record.user_name, ''),
  method = coalesce(record.method, '电话'),
  result = coalesce(record.result, record.action, '继续跟进'),
  content = coalesce(record.content, record.note, ''),
  is_effective_contact = coalesce(record.is_effective_contact, false),
  is_invalid_contact = coalesce(record.is_invalid_contact, false),
  no_need_full_follow = coalesce(record.no_need_full_follow, false)
from public.customers customer
where customer.id = record.customer_id;

alter table public.follow_records
  alter column content set not null;

update public.customers customer
set
  first_contacted_at = coalesce(customer.first_contacted_at, history.first_follow_at),
  effective_contact_at = coalesce(customer.effective_contact_at, history.effective_at),
  last_follow_at = coalesce(customer.last_follow_at, history.last_follow_at),
  last_follow_summary = coalesce(customer.last_follow_summary, history.last_content),
  lead_follow_status = case
    when customer.lead_follow_status in ('effective', 'invalid', 'rejected', 'converted') then customer.lead_follow_status
    when history.effective_at is not null then 'effective'
    when history.invalid_at is not null then 'invalid'
    when history.first_follow_at is not null then 'contacted'
    else coalesce(customer.lead_follow_status, 'new')
  end
from (
  select
    customer_id,
    min(created_at) as first_follow_at,
    max(created_at) as last_follow_at,
    max(created_at) filter (where is_effective_contact) as effective_at,
    max(created_at) filter (where is_invalid_contact) as invalid_at,
    (array_agg(content order by created_at desc))[1] as last_content
  from public.follow_records
  group by customer_id
) history
where customer.id = history.customer_id;

create index if not exists customers_owner_lead_created_idx
  on public.customers(owner, lead_created_at desc);

create index if not exists customers_lead_follow_status_idx
  on public.customers(lead_follow_status);

create index if not exists customers_team_lead_created_idx
  on public.customers(team_name, lead_created_at desc);

create index if not exists follow_records_customer_created_idx
  on public.follow_records(customer_id, created_at desc);

create index if not exists follow_records_operator_created_idx
  on public.follow_records(operator, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

drop trigger if exists follow_records_set_updated_at on public.follow_records;
create trigger follow_records_set_updated_at
before update on public.follow_records
for each row execute function public.set_updated_at();

notify pgrst, 'reload schema';

select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('customers', 'follow_records')
  and column_name in (
    'lead_created_at', 'first_contacted_at', 'effective_contact_at', 'lead_follow_status',
    'no_need_full_follow', 'no_need_reason', 'change_owner_suggested_at', 'change_owner_reason',
    'last_follow_at', 'next_follow_at', 'last_follow_summary', 'operator', 'method', 'result',
    'content', 'tags', 'is_effective_contact', 'is_invalid_contact', 'created_at', 'updated_at'
  )
order by table_name, ordinal_position;
