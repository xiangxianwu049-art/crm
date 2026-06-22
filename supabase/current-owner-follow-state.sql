alter table public.customers
  add column if not exists current_owner_assigned_at timestamptz,
  add column if not exists current_owner_assigned_by text,
  add column if not exists current_owner_followed_at timestamptz;

create index if not exists customers_owner_assigned_idx
on public.customers(owner, current_owner_assigned_at desc);

create index if not exists customers_current_owner_followed_idx
on public.customers(current_owner_followed_at);

create index if not exists follow_records_customer_operator_created_idx
on public.follow_records(customer_id, operator, created_at desc);

update public.customers as c
set
  current_owner_assigned_at = coalesce(
    c.current_owner_assigned_at,
    c.created_at,
    c.created_date::timestamptz,
    now()
  ),
  current_owner_assigned_by = coalesce(c.current_owner_assigned_by, c.created_by, 'system_backfill')
where c.owner is not null
  and trim(c.owner) <> ''
  and lower(trim(c.owner)) not in ('null', '未分配');

update public.customers as c
set
  current_owner_assigned_at = null,
  current_owner_assigned_by = null,
  current_owner_followed_at = null
where c.owner is null
  or trim(c.owner) = ''
  or lower(trim(c.owner)) in ('null', '未分配');

update public.customers as c
set current_owner_followed_at = f.first_follow_at
from (
  select
    c2.id as customer_id,
    min(fr.created_at) as first_follow_at
  from public.customers as c2
  left join public.users as u
    on u.username = c2.owner
  join public.follow_records as fr
    on fr.customer_id = c2.id
  where c2.owner is not null
    and trim(c2.owner) <> ''
    and lower(trim(c2.owner)) not in ('null', '未分配')
    and fr.created_at >= coalesce(c2.current_owner_assigned_at, c2.created_at, now())
    and (
      fr.operator = c2.owner
      or fr.user_name = c2.owner
      or (u.display_name is not null and fr.operator = u.display_name)
      or (u.display_name is not null and fr.user_name = u.display_name)
    )
  group by c2.id
) as f
where c.id = f.customer_id
  and c.current_owner_followed_at is null;

notify pgrst, 'reload schema';
