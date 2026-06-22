# Supabase 数据库初始化

当前 CRM 的客户、跟进记录、客户备注、操作日志和 AI 分析结果已改为由 Supabase 读写。LocalStorage 仅保留演示登录会话，并在首次连接远端空库时用于迁移旧客户数据。

## 1. 创建 Supabase 项目

1. 在 Supabase 控制台创建项目。
2. 打开 **SQL Editor**。
3. 执行 [`supabase/schema.sql`](../supabase/schema.sql)。
4. 脚本会创建并初始化 `roles`。
5. 在 **Authentication > Users** 创建员工登录邮箱和密码。
6. 将 Auth 用户写入 `public.users`，示例：

```sql
insert into public.users (id, username, display_name, role_id, team_name)
select id, email, '系统管理员', 'admin', '管理层'
from auth.users
where email = 'admin@example.com'
on conflict (id) do update set
  username = excluded.username,
  display_name = excluded.display_name,
  role_id = excluded.role_id,
  team_name = excluded.team_name;
```

7. 执行 `npm run supabase:verify` 验证全部表。

## 2. 安装官方 SDK

本项目只使用 Supabase 官方 JavaScript SDK：

```bash
npm install @supabase/supabase-js
```

当前项目已安装 `@supabase/supabase-js` 官方 SDK。

## 3. 配置环境变量

创建 `.env.local`：

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

`SUPABASE_SERVICE_ROLE_KEY` 只能在服务端 Route Handler 或后台任务中使用，禁止暴露到浏览器。

## 4. 创建 TypeScript 客户端

浏览器客户端位于 `src/lib/supabase/client.ts`，使用官方 SDK：

```ts
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

const config = getSupabasePublicConfig();
if (!config) throw new Error("Supabase 环境变量未配置");

export const supabase = createClient<Database>(config.url, config.anonKey);
```

服务端管理客户端必须使用 `SUPABASE_SERVICE_ROLE_KEY`，并且只能放在服务端模块中。

## 5. 数据接管说明

客户、跟进记录、客户备注、操作日志和 AI 分析结果均通过 Supabase SDK 实时读写。首次连接时，如果远端 `customers` 为空，系统会迁移旧 LocalStorage 客户或演示种子客户，然后删除旧客户缓存。

登录已经使用 Supabase Auth。当前 schema 暂时允许 anon/authenticated 角色进行 CRM CRUD，以便完成数据库接管验证；正式上线前应按 `users.role_id` 收紧 RLS。

## 6. 表结构说明

| 表 | 用途 |
| --- | --- |
| `users` | 员工档案 |
| `roles` | 角色与权限配置 |
| `customers` | 客户资料、生命周期和归属 |
| `customer_notes` | 长期客户备注 |
| `follow_records` | 跟进记录 |
| `operation_logs` | 客户流转和操作日志 |
| `ai_analysis` | AI 分析结果与输入快照 |

## 7. DeepSeek 预留

未来可在 `POST /api/ai/analyze-customer` 中：

1. 从 Supabase 查询客户、标签、备注和跟进记录。
2. 调用 DeepSeek。
3. 将结果写入 `ai_analysis`。
4. 返回最新分析结果到客户详情页。

## 8. 完整验证流程

在 Supabase SQL Editor 执行最新的 `supabase/schema.sql` 后，运行：

```bash
npm run supabase:verify
npm run supabase:verify-crud
```

`supabase:verify` 会确认七张目标表可读取。`supabase:verify-crud` 会自动执行：

1. 新增测试客户。
2. 编辑客户资料和阶段。
3. 保存客户备注。
4. 新增跟进记录。
5. 保存 AI 分析结果。
6. 重新查询并验证持久化。
7. 自动删除测试客户。

页面手工测试：

1. 运行 `npm run dev`，使用管理员账号登录。
2. 进入“客户管理”，新增客户。
3. 打开该客户详情，修改资料并保存。
4. 提交一条跟进记录。
5. 点击“AI重新分析”。
6. 刷新客户详情页，确认资料、跟进和 AI 分析仍存在。
7. 在 Supabase Table Editor 检查 `customers`、`follow_records`、`customer_notes`、`ai_analysis` 和 `operation_logs`。
