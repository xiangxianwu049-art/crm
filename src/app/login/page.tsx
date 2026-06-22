"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    const data = new FormData(event.currentTarget);
    const result = await login(
      String(data.get("username")),
      String(data.get("password")),
    );

    setSubmitting(false);

    if (result.ok) {
      router.replace("/my-customers");
      router.refresh();
      return;
    }

    setError(result.message);
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="brand-mark"><span /></div>
        <span className="eyebrow">CREDIT SALES CRM</span>
        <h1>让每一次客户跟进<br />都有清晰结果</h1>
        <p>客户分层、销售过程、团队管理和 AI 分析汇聚在一个专业工作台。</p>
        <div className="login-points">
          <span><Icon name="users" />角色数据权限</span>
          <span><Icon name="chart" />销售全局洞察</span>
          <span><Icon name="bell" />智能跟进提醒</span>
        </div>
      </section>

      <form className="login-card" onSubmit={submit}>
        <div>
          <span className="eyebrow">欢迎回来</span>
          <h2>登录盈川 CRM</h2>
          <p>使用员工账号和密码登录</p>
        </div>

        {error && <div className="login-error">{error}</div>}

        <label>
          登录账号
          <input
            name="username"
            type="text"
            required
            autoComplete="username"
            placeholder="请输入账号，例如 admin"
          />
        </label>

        <label>
          登录密码
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="请输入密码"
          />
        </label>

        <button className="primary" type="submit" disabled={submitting}>
          {submitting ? "正在登录..." : "登录系统"}
          {!submitting && <Icon name="arrow" size={16} />}
        </button>
      </form>
    </main>
  );
}
