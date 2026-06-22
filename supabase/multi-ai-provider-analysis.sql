-- 盈川 CRM 多 AI 模型统一客户分析中心迁移。
-- 可重复执行，不删除、不覆盖已有 ai_analysis 数据。

alter table public.ai_analysis add column if not exists provider text;
alter table public.ai_analysis add column if not exists model text;
alter table public.ai_analysis add column if not exists analysis_mode text;
alter table public.ai_analysis add column if not exists analysis_type text;
alter table public.ai_analysis add column if not exists prompt_version text;
alter table public.ai_analysis add column if not exists input_summary text;
alter table public.ai_analysis add column if not exists qwen_output text;
alter table public.ai_analysis add column if not exists deepseek_output text;
alter table public.ai_analysis add column if not exists doubao_output text;
alter table public.ai_analysis add column if not exists final_output text;
alter table public.ai_analysis add column if not exists output_text text;
alter table public.ai_analysis add column if not exists latency_ms integer;
alter table public.ai_analysis add column if not exists tokens_input integer;
alter table public.ai_analysis add column if not exists tokens_output integer;
alter table public.ai_analysis add column if not exists status text;
alter table public.ai_analysis add column if not exists error_message text;
alter table public.ai_analysis add column if not exists created_by text;

update public.ai_analysis
set
  provider = coalesce(provider, 'deepseek'),
  model = coalesce(model, 'deepseek-chat'),
  analysis_mode = coalesce(analysis_mode, 'single'),
  analysis_type = coalesce(analysis_type, 'customer_analysis'),
  prompt_version = coalesce(prompt_version, 'legacy-deepseek'),
  final_output = coalesce(final_output, analysis_text, profile, sales_script, next_action),
  output_text = coalesce(output_text, analysis_text, profile, sales_script, next_action),
  status = coalesce(status, 'success')
where provider is null
   or analysis_mode is null
   or final_output is null
   or status is null;

alter table public.ai_analysis drop constraint if exists ai_analysis_mode_check;
alter table public.ai_analysis
  add constraint ai_analysis_mode_check
  check (analysis_mode is null or analysis_mode in ('single', 'auto', 'multi'));

alter table public.ai_analysis drop constraint if exists ai_analysis_status_check;
alter table public.ai_analysis
  add constraint ai_analysis_status_check
  check (status is null or status in ('success', 'partial', 'failed'));

create index if not exists ai_analysis_customer_created_idx
on public.ai_analysis(customer_id, completed_at desc);

create index if not exists ai_analysis_provider_created_idx
on public.ai_analysis(provider, completed_at desc);

create index if not exists ai_analysis_status_created_idx
on public.ai_analysis(status, completed_at desc);

notify pgrst, 'reload schema';

select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_analysis'
order by ordinal_position;
