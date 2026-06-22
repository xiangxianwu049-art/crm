# 数据库结构说明

Supabase 是当前系统的正式主数据源。本文件记录主要表的业务用途和关键字段；实际字段以 Supabase 数据库及迁移 SQL 为准。

## `customers`

客户主表，用于保存客户资料、负责人、客户池、业务阶段和漏跟状态。

### 客户资料与列表管理字段

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `id` | `text` | 客户主键，也是批量操作时使用的客户标识。 |
| `name` | `text` | 客户姓名，用于列表展示、关键词筛选和排序。 |
| `company` | `text` | 单位或客户类型，用于列表展示和关键词筛选。 |
| `phone` | `text` | 原始联系电话，保留录入格式。 |
| `phone_normalized` | `text`，生成列，可为空 | 从 `phone` 自动提取数字，并将 `86` 开头的 11 位中国大陆手机号统一为后 11 位；用于客户手机号查重。该字段由数据库生成，不应由应用手动写入。 |
| `product` | `text` | 客户意向产品，用于列表展示和筛选。 |
| `value` | `text` | 旧版格式化申请金额，继续用于兼容现有页面展示。 |
| `requested_amount` | `numeric(14,2)`，可为空 | 标准数值申请金额，用于金额范围筛选和数值排序。 |
| `source` | `text`，可为空 | 客户来源，用于高级筛选。 |
| `tags` | `text[]` | 客户标签，用于客户资料和后续筛选扩展。 |

### 归属、客户池与批量操作字段

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `owner` | `text`，可为空 | 负责人用户名，用于权限范围、负责人筛选和批量分配。 |
| `owner_id` | `text`，可为空 | 负责人 ID，用于稳定关联和批量分配。 |
| `team_name` | `text`，可为空 | 所属团队，用于主管数据范围和团队筛选。 |
| `created_by` | `text`，可为空 | 客户录入人。 |
| `pool` | `text` | 客户池状态：`mine`、`important`、`openSea`、`publicPool`、`reassign`；用于列表分组、筛选、批量进公海和批量标记重要客户。 |
| `level` | `text` | 客户等级：`S`、`A`、`B`、`C`，用于筛选。 |
| `stage` | `text` | 销售阶段，用于筛选和排序展示。 |
| `reassign_reason` | `text`，可为空 | 转入再分配池的原因。 |

重要客户当前由 `pool = 'important'` 表示。数据库当前没有 `is_important` 字段。

批量选择本身是页面临时状态，不保存到数据库；批量分配、批量进公海、批量标记重要客户和批量删除均以客户 `id` 集合作为操作目标，并更新上述现有字段。

客户删除当前为硬删除。数据库当前没有 `deleted_at` 字段。

### 跟进与时间字段

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `lead_created_at` | `timestamptz`，可为空 | 线索进入系统时间，用于新数据漏跟统计和时间排序。 |
| `lead_follow_status` | `text`，可为空 | 新线索跟进状态。 |
| `first_contacted_at` | `timestamptz`，可为空 | 首次跟进时间。 |
| `effective_contact_at` | `timestamptz`，可为空 | 首次有效触达时间。 |
| `no_need_full_follow` | `boolean`，可为空 | 是否豁免完整跟进要求。 |
| `no_need_reason` | `text`，可为空 | 豁免原因。 |
| `last_follow_at` | `timestamptz`，可为空 | 最近跟进时间，用于列表筛选、排序和提醒。 |
| `next_follow_at` | `timestamptz`，可为空 | 下次跟进时间，用于筛选、排序和重要客户跟进安排。 |
| `last_follow_summary` | `text`，可为空 | 最近一次跟进摘要，用于列表和提醒展示。 |
| `created_at` | `timestamptz` | 数据库创建时间，用于分页排序。 |
| `updated_at` | `timestamptz` | 数据库更新时间，用于分页排序。 |

### 客户列表相关索引

基础与归属索引：

- `customers_owner_idx`：`owner`
- `customers_owner_id_idx`：`owner_id`
- `customers_pool_idx`：`pool`
- `customers_stage_idx`：`stage`
- `customers_level_idx`：`level`
- `customers_created_at_idx`：`created_at desc`
- `customers_team_pool_idx`：`team_name, pool`
- `customers_pool_updated_idx`：`pool, updated_at desc`

客户列表增强索引：

- `customers_phone_normalized_idx`：`phone_normalized` 非空值，用于手机号查重。
- `customers_requested_amount_idx`：`requested_amount`，用于金额筛选和排序。
- `customers_pool_created_at_idx`：`pool, created_at desc`，用于客户池分页排序。
- `customers_owner_pool_created_at_idx`：`owner, pool, created_at desc`，用于负责人范围内的客户池分页。
- `customers_team_pool_created_at_idx`：`team_name, pool, created_at desc`，用于团队范围内的客户池分页。
- `customers_stage_created_at_idx`：`stage, created_at desc`，用于销售阶段筛选和分页。
- `customers_source_created_at_idx`：`source, created_at desc`，用于客户来源筛选和分页。
- `customers_last_follow_at_idx`：`last_follow_at desc`，用于最近跟进排序。
- `customers_next_follow_at_idx`：`next_follow_at`，用于下次跟进筛选和排序。
- `customers_name_trgm_idx`：`name` 的 GIN trigram 索引，用于姓名模糊搜索。
- `customers_company_trgm_idx`：`company` 的 GIN trigram 索引，用于单位模糊搜索。
- `customers_phone_trgm_idx`：`phone` 的 GIN trigram 索引，用于原始手机号模糊搜索。

## `users`

员工账号和组织关系表，用于账号密码登录、角色绑定和直属上下级管理。

关键字段：

- `id`、`username`、`display_name`
- `password_hash`
- `role_id`
- `team_name`
- `manager_username`
- `is_active`
- `created_at`、`updated_at`

## `roles`

角色表，用于定义系统角色。

主要角色：`admin`、`manager`、`sales`。

关键字段：`id`、`name`、`description`。

## `permissions`

权限定义表，用于保存菜单和操作权限。

常见权限：

- `customer.view`
- `customer.edit`
- `customer.delete`
- `customer.assign`
- `customer.export`
- `customer.import`：允许 admin、manager（以及存在时的 boss）通过 Excel / CSV 导入客户；sales 第一版不开放。
- `followup.create`
- `followup.view`
- `sales.report`
- `employee.manage`
- `permission.manage`

## `role_permissions`

角色与权限的关系表，用于动态决定菜单显示和页面访问权限。

关键字段：`role_id`、`permission_id`。

## `follow_records`

客户跟进记录表，用于保存每次真实触达、跟进结果、下次跟进时间和漏跟判断依据。

关键字段：

- `id`、`customer_id`、`customer_name`
- `operator`
- `method`、`result`、`content`、`tags`
- `is_effective_contact`、`is_invalid_contact`
- `no_need_full_follow`、`no_need_reason`
- `next_follow_at`
- `created_at`、`updated_at`

## `operation_logs`

操作日志表，用于记录客户创建、转移、领取、状态修改和其他重要业务操作。

关键字段：`id`、`customer_id`、`operator`、`action`、`content`、`created_at`。

## `ai_analysis`

AI 客户分析结果表，用于保存 DeepSeek、Qwen、Doubao、OpenAI 单模型或多模型协作产生的销售指导内容。

关键字段：

- `id`、`customer_id`、`customer_name`
- `analysis_text`
- `input_snapshot`
- `provider`、`model`、`analysis_mode`、`analysis_type`、`prompt_version`
- `input_summary`：已脱敏的模型输入摘要
- `qwen_output`、`deepseek_output`、`doubao_output`
- `final_output`、`output_text`
- `latency_ms`、`tokens_input`、`tokens_output`
- `status`、`error_message`、`created_by`
- 旧结构化分析兼容字段
- `created_at`、`updated_at`

## `customer_notes`

客户备注表，用于保存长期客户备注。客户备注不等同于跟进记录，不应自动进入跟进时间轴。

关键字段：`id`、`customer_id`、`content`、`operator`、`created_at`、`updated_at`。

## `import_batches`

客户导入批次记录表。第一版保存批次汇总，不单独保存错误行详情；错误与重复详情由导入预览和导入结果 API 返回。

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `id` | `uuid` | 导入批次主键。 |
| `filename` | `text` | 原始 Excel / CSV 文件名。 |
| `total_count` | `integer` | 文件客户数据总行数。 |
| `success_count` | `integer` | 成功导入数量。 |
| `duplicate_count` | `integer` | 根据标准化手机号识别出的重复数量。 |
| `error_count` | `integer` | 手机号、金额、日期等校验错误数量。 |
| `skipped_count` | `integer` | 重复和错误导致的跳过数量。 |
| `operator` | `text` | 执行导入的账号用户名。 |
| `created_at` | `timestamptz` | 导入批次创建时间。 |

索引：

- `import_batches_created_at_idx`：`created_at desc`，用于按时间查看导入批次。
- `import_batches_operator_created_at_idx`：`operator, created_at desc`，用于按操作人和时间查看导入批次。

客户导入使用 `customers.phone_normalized` 和 `customers_phone_normalized_idx` 做手机号查重；导入客户默认阶段为“新线索”，未匹配负责人时 admin/boss 客户进入 `publicPool`，manager 客户进入其团队待分配池。

## `assignment_rules`

新客户自动分配规则表。关键字段：

- `team_name`、`source`：规则适用团队和客户来源，空值表示全部。
- `strategy`：`round_robin` 顺序轮询或 `least_customers` 最少客户优先。
- `assignee_usernames`：参与自动分配的销售账号。
- `daily_limit`、`priority`、`is_active`：每日上限、匹配优先级和启停状态。
- `last_assignee_username`：顺序轮询游标。

## `assignment_logs`

自动分配记录表，保存客户、负责人、命中规则、分配原因和时间。

## `source_channels`

渠道来源字典表，用于统一客户来源名称。客户录入页和自动分配规则会读取启用渠道。

关键字段：

- `name`：渠道名称，例如销售录入、表格导入、广告线索。
- `category`：渠道分类，例如广告投放、渠道合作、手动录入。
- `team_name`：适用团队，空值表示全局渠道。
- `is_active`：是否启用；停用后不再作为新客户来源选项。
- `sort_order`：排序值。
- `remark`、`created_by`、`created_at`、`updated_at`：备注和维护信息。

## `customer_flow_settings`

客户自动流转设置表。按全局或团队范围保存公海回收和再分配规则。

关键字段：

- `scope_key`、`team_name`：规则范围。
- `is_active`：流转总开关。
- `auto_open_sea_enabled`、`inactive_days`、`lost_contact_days`：公海自动回收开关和天数。
- `auto_reassign_enabled`、`reassign_after_days`：新数据自动进入再分配池的开关和天数。
- `updated_by`、`created_at`、`updated_at`：维护信息。

## `reminder_settings`

提醒设置表。按全局或团队范围保存跟进提醒和飞书推送开关。

关键字段：

- `scope_key`、`team_name`：规则范围。
- `is_active`：提醒总开关。
- `today_follow_enabled`、`overdue_enabled`、`inactive_enabled`：今日应跟进、逾期未跟进、长期未跟进开关。
- `inactive_days`：长期未跟进天数，默认 3 天。
- `feishu_followup_enabled`、`feishu_leak_enabled`：飞书跟进提醒和漏跟统计推送开关。
- `morning_push_time`、`evening_push_time`、`night_push_time`：后续定时任务预留时间。
