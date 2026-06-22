-- 盈川 CRM：渠道来源管理
-- 可直接在 Supabase SQL Editor 重复执行，不删除现有数据。

create table if not exists public.source_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default '未分类',
  team_name text,
  is_active boolean not null default true,
  sort_order integer not null default 100,
  remark text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.source_channels (name, category, team_name, is_active, sort_order, remark, created_by)
select name, category, team_name, is_active, sort_order, remark, created_by
from (values
  ('销售录入', '手动录入', null, true, 10, '业务员手动录入客户', 'system'),
  ('表格导入', '批量导入', null, true, 20, 'Excel / CSV 导入客户', 'system'),
  ('广告线索', '广告投放', null, true, 30, '广告渠道获取的新线索', 'system'),
  ('渠道转介绍', '渠道合作', null, true, 40, '合作方或老客户转介绍', 'system')
) as seed(name, category, team_name, is_active, sort_order, remark, created_by)
where not exists (
  select 1
  from public.source_channels existing
  where existing.name = seed.name
    and coalesce(existing.team_name, '') = coalesce(seed.team_name, '')
);

create unique index if not exists source_channels_name_team_unique_idx
  on public.source_channels(name, coalesce(team_name, ''));

create index if not exists source_channels_team_active_idx
  on public.source_channels(team_name, is_active, sort_order);

create index if not exists source_channels_name_idx
  on public.source_channels(name);

create or replace function public.set_source_channels_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists source_channels_set_updated_at on public.source_channels;
create trigger source_channels_set_updated_at
before update on public.source_channels
for each row execute function public.set_source_channels_updated_at();

grant select, insert, update, delete on public.source_channels to service_role;
revoke all on public.source_channels from anon, authenticated;
alter table public.source_channels enable row level security;

notify pgrst, 'reload schema';

select * from public.source_channels order by sort_order, created_at;
