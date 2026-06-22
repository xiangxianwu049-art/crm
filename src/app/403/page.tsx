import Link from "next/link";

export default function ForbiddenPage() {
  return <main className="auth-loading"><div className="forbidden-card"><strong>403</strong><h1>无权访问此页面</h1><p>当前角色未获得所需权限，请联系管理员。</p><Link className="primary" href="/my-customers">返回我的客户</Link></div></main>;
}
