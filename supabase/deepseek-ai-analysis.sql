-- DeepSeek AI 客户分析数据表。
-- 可直接在 Supabase SQL Editor 执行，可重复执行，不会删除已有分析数据。

create table if not exists public.ai_analysis (
  id text primary key,
  customer_id text not null references public.customers(id) on delete cascade,
  customer_name text not null default '',
  probability integer,
  customer_grade text,
  risk_level text,
  profile text,
  recommended_product text,
  next_action text,
  sales_script text,
  input_snapshot jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ai_analysis add column if not exists customer_id text;
alter table public.ai_analysis add column if not exists customer_name text not null default '';
alter table public.ai_analysis add column if not exists probability integer;
alter table public.ai_analysis add column if not exists customer_grade text;
alter table public.ai_analysis add column if not exists risk_level text;
alter table public.ai_analysis add column if not exists profile text;
alter table public.ai_analysis add column if not exists recommended_product text;
alter table public.ai_analysis add column if not exists next_action text;
alter table public.ai_analysis add column if not exists sales_script text;
alter table public.ai_analysis add column if not exists input_snapshot jsonb not null default '{}'::jsonb;
alter table public.ai_analysis add column if not exists completed_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists created_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists updated_at timestamptz not null default now();

update public.ai_analysis analysis
set customer_name = customer.name
from public.customers customer
where analysis.customer_id = customer.id
  and coalesce(analysis.customer_name, '') = '';

alter table public.ai_analysis drop constraint if exists ai_analysis_probability_check;
alter table public.ai_analysis
  add constraint ai_analysis_probability_check
  check (probability is null or probability between 0 and 100);

alter table public.ai_analysis drop constraint if exists ai_analysis_customer_grade_check;
alter table public.ai_analysis
  add constraint ai_analysis_customer_grade_check
  check (customer_grade is null or customer_grade in ('A', 'B', 'C'));

alter table public.ai_analysis drop constraint if exists ai_analysis_risk_level_check;
alter table public.ai_analysis
  add constraint ai_analysis_risk_level_check
  check (risk_level is null or risk_level in ('低风险', '中风险', '高风险'));

create index if not exists ai_analysis_customer_completed_idx
on public.ai_analysis(customer_id, completed_at desc);

create or replace function public.set_ai_analysis_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ai_analysis_set_updated_at on public.ai_analysis;
create trigger ai_analysis_set_updated_at
before update on public.ai_analysis
for each row execute function public.set_ai_analysis_updated_at();

-- CRM 使用服务端 Service Role 读取和写入分析结果，浏览器不能直接绕过权限接口。
alter table public.ai_analysis enable row level security;
revoke all on public.ai_analysis from anon, authenticated;

notify pgrst, 'reload schema';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_analysis'
order by ordinal_position;

select count(*) as ai_analysis_count
from public.ai_analysis;
