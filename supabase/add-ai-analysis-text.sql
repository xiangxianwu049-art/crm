-- 为 DeepSeek 自然语言客户分析增加完整文本字段。
-- 可直接在 Supabase SQL Editor 执行，不删除已有结构化字段或历史数据。

alter table public.ai_analysis
add column if not exists analysis_text text;

-- 将旧分析内容回填为可展示文本，已有 analysis_text 不会被覆盖。
update public.ai_analysis
set analysis_text = coalesce(
  nullif(profile, ''),
  nullif(sales_script, ''),
  nullif(next_action, '')
)
where analysis_text is null;

notify pgrst, 'reload schema';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ai_analysis'
  and column_name = 'analysis_text';
