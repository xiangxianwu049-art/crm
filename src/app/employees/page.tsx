"use client";

import { FormEvent, ReactNode, useState } from "react";
import { Icon } from "@/components/icon";
import { useAuth } from "@/lib/auth";
import { useCustomers } from "@/lib/customer-storage";
import { useDirectory } from "@/lib/supabase/use-directory";
import { createEmployee, deleteEmployee, resetEmployeePassword, setEmployeeActive } from "@/lib/supabase/admin-api";
import type { DirectoryUser } from "@/lib/supabase/crm-repository";

const roleLabels: Record<string, string> = {
  boss: "老板",
  admin: "管理员",
  manager: "销售主管",
  sales: "销售员",
};

const roleLevels: Record<string, string> = {
  boss: "最高管理层",
  admin: "系统管理层",
  manager: "团队负责人",
  sales: "一线业务",
};

function getRoleLabel(roleId: string) {
  return roleLabels[roleId] || roleId;
}

function suggestUsername(name: string) {
  const pinyin: Record<string, string> = {
    张: "zhang", 三: "san", 李: "li", 四: "si", 王: "wang", 五: "wu",
    赵: "zhao", 六: "liu", 陈: "chen", 周: "zhou", 吴: "wu", 郑: "zheng",
  };
  const ascii = name.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const translated = Array.from(name.trim()).map((character) => pinyin[character] || "").join("");
  return ascii || translated || `staff${String(Date.now()).slice(-6)}`;
}

export default function Page() {
  const { user } = useAuth();
  const { users, roles, hierarchyReady, refresh } = useDirectory();
  const { allCustomers } = useCustomers();
  const [modal, setModal] = useState(false);
  const [username, setUsername] = useState("");
  const [roleId, setRoleId] = useState("sales");
  const [managerUsername, setManagerUsername] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const visibleRoles = user?.roleId === "manager" ? roles.filter((role) => role.id === "sales") : roles;
  const hierarchyRoots = users.filter((person) => !person.managerUsername || !users.some((candidate) => candidate.username === person.managerUsername));
  const activeUsers = users.filter((person) => person.active);
  const managerCount = users.filter((person) => person.roleId === "manager").length;
  const adminCount = users.filter((person) => ["admin", "boss"].includes(person.roleId)).length;
  const salesCount = users.filter((person) => person.roleId === "sales").length;
  const disabledCount = users.length - activeUsers.length;

  function renderHierarchy(person: DirectoryUser, depth = 0): ReactNode {
    const reports = users.filter((candidate) => candidate.managerUsername === person.username);
    const owned = allCustomers.filter((customer) => customer.owner === person.username || customer.owner === person.displayName);
    const important = owned.filter((customer) => customer.level === "A").length;
    const inProgress = owned.filter((customer) => ["资料收集", "资质初审", "方案匹配", "银行进件", "审批中"].includes(customer.stage)).length;
    const manager = users.find((candidate) => candidate.username === person.managerUsername);
    return <div className={`organization-branch depth-${depth}`} key={person.id}>
      <article className={`organization-person organization-node depth-${depth} ${person.active ? "" : "is-disabled"}`} style={{ marginLeft: `${depth * 22}px` }}>
        <div className={`mini-avatar color-${depth % 4}`}>{person.displayName[0]}</div>
        <div className="organization-node-main">
          <div className="organization-title-row">
            <strong>{person.displayName}</strong>
            <em>{getRoleLabel(person.roleId)}</em>
            {!person.active && <span className="status-pill muted">停用</span>}
          </div>
          <p>{person.username} · {person.teamName || "未分组"} · {roleLevels[person.roleId] || "组织成员"}</p>
          <small>{manager ? `直属主管：${manager.displayName}（${manager.username}）` : "顶层账号 / 无直属主管"}</small>
        </div>
        <div className="organization-node-stats">
          <span><b>{reports.length}</b><small>直属下属</small></span>
          <span><b>{owned.length}</b><small>负责客户</small></span>
          <span><b>{important}</b><small>重要客户</small></span>
          <span><b>{inProgress}</b><small>推进中</small></span>
        </div>
      </article>
      {reports.length > 0 && <div className="organization-children">{reports.map((report) => renderHierarchy(report, depth + 1))}</div>}
    </div>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    setError("");
    try {
      const result = await createEmployee({ displayName: String(data.get("displayName")), username: String(data.get("username")), password: String(data.get("password")), teamName: String(data.get("teamName")), roleId: String(data.get("roleId")), managerUsername: String(data.get("managerUsername") || "") });
      await refresh();
      setNotice(`员工创建成功。登录账号：${result.username}`);
      setModal(false);
      form.reset();
      setUsername("");
      setRoleId("sales");
      setManagerUsername("");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "新增员工失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function resetPassword(person: DirectoryUser) {
    const password = window.prompt(`为 ${person.displayName} 设置新密码`, "123456");
    if (!password) return;
    try { await resetEmployeePassword(person.id, password); setNotice(`${person.displayName} 的密码已重置。`); }
    catch (actionError) { setError(actionError instanceof Error ? actionError.message : "重置密码失败"); }
  }

  async function toggleActive(person: DirectoryUser) {
    try { await setEmployeeActive(person.id, !person.active); await refresh(); setNotice(`${person.displayName} 已${person.active ? "停用" : "启用"}。`); }
    catch (actionError) { setError(actionError instanceof Error ? actionError.message : "更新账号状态失败"); }
  }

  async function remove(person: DirectoryUser) {
    if (!window.confirm(`确认删除员工“${person.displayName}”？该操作会同时删除登录账号。`)) return;
    try { await deleteEmployee(person.id); await refresh(); setNotice(`${person.displayName} 已删除。`); }
    catch (actionError) { setError(actionError instanceof Error ? actionError.message : "删除员工失败"); }
  }

  return <>
    <div className="page-heading"><div><span className="eyebrow">团队管理</span><h2>员工管理</h2><p>按直属主管管理员工，主管只管理自己的直属下属。</p></div><button className="primary" onClick={()=>{setError("");setModal(true)}}><Icon name="plus" size={16}/>新增员工</button></div>
    {notice&&<div className="success-notice">{notice}<button onClick={()=>setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error&&<div className="login-error employee-error">{error}</div>}
    {!hierarchyReady&&<div className="attention-banner yellow-attention"><Icon name="bell" size={16}/><div><strong>组织架构字段尚未创建</strong><p>当前仍可查看员工，请执行 add-manager-username.sql 后启用直属主管关系。</p></div></div>}
    <section className="panel organization-panel"><div className="panel-head"><div><h3>组织上下级</h3><p>客户和数据权限严格按照直属主管关系计算，不再把同部门人员自动视为下属。</p></div><span className="result-count">{users.length} 位员工</span></div><div className="organization-summary-grid"><article><span>在职员工</span><strong>{activeUsers.length}</strong><p>可登录并参与分配</p></article><article><span>管理层</span><strong>{adminCount}</strong><p>老板 / 管理员</p></article><article><span>销售主管</span><strong>{managerCount}</strong><p>管理直属下属</p></article><article><span>一线销售</span><strong>{salesCount}</strong><p>只看本人客户</p></article><article><span>停用账号</span><strong>{disabledCount}</strong><p>不参与分配</p></article></div><div className="organization-rule-strip"><Icon name="users" size={16}/><div><strong>组织权限链路</strong><p>老板 / 管理员看全部，主管看自己和直属下属，销售只看自己负责客户。团队客户统计不再只靠部门名称判断。</p></div></div><div className="organization-tree enhanced-organization-tree">{hierarchyRoots.map((person)=>renderHierarchy(person))}</div>{!users.length&&<div className="empty-state compact-empty"><strong>暂无组织成员</strong></div>}</section>
    <section className="panel"><div className="employee-grid">{users.map((person,i)=>{const owned=allCustomers.filter((customer)=>customer.owner===person.username||customer.owner===person.displayName);const manager=users.find((candidate)=>candidate.username===person.managerUsername);return <article className="employee-card" key={person.id}><div className={`mini-avatar color-${i}`}>{person.displayName[0]}</div><div><h3>{person.displayName}</h3><p>{person.username} · {person.roleId}</p><p>部门：{person.teamName} · 直属主管：{manager?`${manager.displayName}（${manager.username}）`:person.managerUsername||"无"}</p></div><span className={person.active?"":"employee-disabled"}>{person.active?"在职":"停用"}</span><dl><div><dt>负责客户</dt><dd>{owned.length}</dd></div><div><dt>银行进件</dt><dd>{owned.filter((customer)=>customer.stage==="银行进件").length}</dd></div><div><dt>跟进率</dt><dd>{owned.length?`${Math.round(owned.filter((customer)=>customer.days<3).length/owned.length*100)}%`:"0%"}</dd></div></dl><div className="employee-actions"><button onClick={()=>void resetPassword(person)}>重置密码</button><button onClick={()=>void toggleActive(person)}>{person.active?"停用账号":"启用账号"}</button><button className="danger" onClick={()=>void remove(person)}>删除员工</button></div></article>})}</div>{!users.length&&<div className="empty-state"><strong>暂无员工</strong></div>}</section>
    {modal&&<div className="modal-backdrop"><form className="modal" onSubmit={submit}><div className="modal-head"><div><span className="eyebrow">员工账号</span><h2>新增员工</h2></div><button type="button" onClick={()=>setModal(false)}><Icon name="close" size={16}/></button></div><label>姓名<input name="displayName" required onBlur={(event)=>{if(!username)setUsername(suggestUsername(event.currentTarget.value))}} placeholder="例如：张三"/></label><label>用户名<input name="username" required value={username} onChange={(event)=>setUsername(event.target.value.toLowerCase())} placeholder="例如：zhangsan"/></label><label>密码<input name="password" type="password" required minLength={6} defaultValue="123456"/></label><label>部门<input name="teamName" required defaultValue={user?.teamName||"销售一部"} readOnly={user?.roleId==="manager"}/></label><label>角色<select name="roleId" value={user?.roleId==="manager"?"sales":roleId} onChange={(event)=>{setRoleId(event.target.value);setManagerUsername("")}}>{visibleRoles.map((role)=><option key={role.id} value={role.id}>{role.name} {role.id}</option>)}</select></label><label>直属主管<select name="managerUsername" required={roleId!=="admin"} value={user?.roleId==="manager"?user.username:managerUsername} onChange={(event)=>setManagerUsername(event.target.value)} disabled={user?.roleId==="manager"}><option value="">{roleId==="admin"?"无直属主管":"请选择直属主管"}</option>{users.filter((person)=>person.active&&(roleId==="sales"?["manager","admin"].includes(person.roleId):roleId==="manager"?person.roleId==="admin":false)).map((person)=><option key={person.id} value={person.username}>{person.displayName} · {person.username}</option>)}</select>{user?.roleId==="manager"&&<input type="hidden" name="managerUsername" value={user.username}/>}</label>{error&&<div className="login-error">{error}</div>}<div className="modal-actions"><button type="button" onClick={()=>setModal(false)}>取消</button><button className="primary" type="submit" disabled={submitting}>{submitting?"创建中...":"保存员工"}</button></div></form></div>}
  </>;
}
