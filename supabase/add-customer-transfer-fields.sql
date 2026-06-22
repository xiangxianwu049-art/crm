-- 补齐客户转移、负责人和组织归属所需字段。
-- 可重复执行，不会删除或覆盖现有客户数据。

alter table public.customers add column if not exists owner text;
alter table public.customers add column if not exists owner_id text;
alter table public.customers add column if not exists team_name text;
alter table public.customers add column if not exists pool text not null default 'publicPool';
alter table public.customers add column if not exists stage text not null default '新线索';
alter table public.customers add column if not exists reassign_reason text;
alter table public.customers add column if not exists created_by text;
alter table public.customers add column if not exists updated_at timestamptz not null default now();

alter table public.customers alter column owner drop not null;

create index if not exists customers_owner_idx
on public.customers(owner);

create index if not exists customers_owner_id_idx
on public.customers(owner_id);

create index if not exists customers_team_pool_idx
on public.customers(team_name, pool);

create or replace function public.set_customer_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
before update on public.customers
for each row execute function public.set_customer_updated_at();

notify pgrst, 'reload schema';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'customers'
  and column_name in (
    'owner',
    'owner_id',
    'team_name',
    'pool',
    'stage',
    'reassign_reason',
    'created_by',
    'updated_at'
  )
order by column_name;
