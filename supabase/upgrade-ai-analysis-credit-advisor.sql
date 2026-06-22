-- 升级 AI 客户分析为信贷销售主管 + 债务重组顾问 + 风控初审结构。
-- 可直接在 Supabase SQL Editor 执行。
-- 可重复执行，不删除、不清空已有 ai_analysis 数据。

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

-- 保留旧字段并补齐新版业务分析字段。
alter table public.ai_analysis add column if not exists customer_name text not null default '';
alter table public.ai_analysis add column if not exists probability integer;
alter table public.ai_analysis add column if not exists customer_grade text;
alter table public.ai_analysis add column if not exists risk_level text;
alter table public.ai_analysis add column if not exists profile text;
alter table public.ai_analysis add column if not exists recommended_product text;
alter table public.ai_analysis add column if not exists next_action text;
alter table public.ai_analysis add column if not exists sales_script text;
alter table public.ai_analysis add column if not exists customer_profile text;
alter table public.ai_analysis add column if not exists core_pain text;
alter table public.ai_analysis add column if not exists deal_opportunity text;
alter table public.ai_analysis add column if not exists main_objection text;
alter table public.ai_analysis add column if not exists trust_breakthrough text;
alter table public.ai_analysis add column if not exists recommended_solution text;
alter table public.ai_analysis add column if not exists phone_script text;
alter table public.ai_analysis add column if not exists wechat_script text;
alter table public.ai_analysis add column if not exists manager_alert text;
alter table public.ai_analysis add column if not exists risk_warning text;
alter table public.ai_analysis add column if not exists input_snapshot jsonb not null default '{}'::jsonb;
alter table public.ai_analysis add column if not exists completed_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists created_at timestamptz not null default now();
alter table public.ai_analysis add column if not exists updated_at timestamptz not null default now();

-- 为历史分析补齐客户姓名，并将旧字段回填到对应新字段。
update public.ai_analysis analysis
set customer_name = customer.name
from public.customers customer
where analysis.customer_id = customer.id
  and coalesce(analysis.customer_name, '') = '';

update public.ai_analysis
set
  customer_profile = coalesce(nullif(customer_profile, ''), profile),
  recommended_solution = coalesce(nullif(recommended_solution, ''), recommended_product),
  phone_script = coalesce(nullif(phone_script, ''), sales_script)
where customer_profile is null
   or recommended_solution is null
   or phone_script is null;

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

create index if not exists ai_analysis_grade_risk_idx
on public.ai_analysis(customer_grade, risk_level, completed_at desc);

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

-- AI 分析必须通过 CRM 服务端接口访问，避免浏览器绕过客户权限。
alter table public.ai_analysis enable row level security;
revoke all on public.ai_analysis from anon, authenticated;

notify pgrst, 'reload schema';

-- 验证表结构。
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_analysis'
order by ordinal_position;

-- 验证历史数据仍然存在。
select
  count(*) as total_analysis,
  count(customer_profile) as customer_profile_count,
  count(recommended_solution) as recommended_solution_count,
  count(phone_script) as phone_script_count
from public.ai_analysis;
