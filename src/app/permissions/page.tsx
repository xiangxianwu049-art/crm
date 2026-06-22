"use client";

import { FormEvent, useState } from "react";
import { Icon } from "@/components/icon";
import { createPermission, deletePermission, setRolePermissions, updatePermission } from "@/lib/supabase/admin-api";
import type { DirectoryPermission, DirectoryRole } from "@/lib/supabase/crm-repository";
import { useDirectory } from "@/lib/supabase/use-directory";

type PermissionDraft = { id: string; name: string; description: string };

const emptyDraft: PermissionDraft = { id: "", name: "", description: "" };

export default function Page() {
  const { roles, users, permissions, rolePermissions, refresh } = useDirectory();
  const [editingRole, setEditingRole] = useState<DirectoryRole | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [editingPermission, setEditingPermission] = useState<DirectoryPermission | "new" | null>(null);
  const [draft, setDraft] = useState<PermissionDraft>(emptyDraft);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function openRole(role: DirectoryRole) {
    setEditingRole(role);
    setSelected(rolePermissions.filter((grant) => grant.roleId === role.id).map((grant) => grant.permissionId));
    setError("");
  }

  function openPermission(permission?: DirectoryPermission) {
    setEditingPermission(permission || "new");
    setDraft(permission ? { ...permission } : emptyDraft);
    setError("");
  }

  async function saveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingRole) return;
    try {
      await setRolePermissions(editingRole.id, selected);
      await refresh();
      setEditingRole(null);
      setNotice(`${editingRole.name}权限已保存，相关员工重新登录后生效。`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存角色权限失败");
    }
  }

  async function savePermission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (editingPermission === "new") await createPermission(draft);
      else if (editingPermission) await updatePermission(editingPermission.id, draft);
      await refresh();
      setEditingPermission(null);
      setNotice("权限已保存。");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存权限失败");
    }
  }

  async function removePermission(permission: DirectoryPermission) {
    if (!window.confirm(`确认删除权限“${permission.name}”？角色中的对应授权也会删除。`)) return;
    try {
      await deletePermission(permission.id);
      await refresh();
      setNotice("权限已删除。");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "删除权限失败");
    }
  }

  return <>
    <div className="page-heading">
      <div><span className="eyebrow">系统安全</span><h2>权限管理</h2><p>权限和角色授权均从数据库实时读取。</p></div>
      <button className="primary" onClick={() => openPermission()}><Icon name="plus" size={14}/> 创建权限</button>
    </div>
    {notice && <div className="success-notice">{notice}<button onClick={() => setNotice("")}><Icon name="close" size={15}/></button></div>}
    {error && <div className="login-error employee-error">{error}</div>}

    <section className="panel customer-panel">
      <div className="panel-head"><div><h3>权限列表</h3><p>权限编码用于菜单、页面和操作校验</p></div><span className="result-count">{permissions.length} 项</span></div>
      <div className="permission-catalog">
        {permissions.map((permission) => <article key={permission.id}>
          <div><strong>{permission.name}</strong><code>{permission.id}</code><p>{permission.description || "暂无说明"}</p></div>
          <div className="permission-actions">
            <button onClick={() => openPermission(permission)}>编辑</button>
            <button className="danger" onClick={() => void removePermission(permission)}>删除</button>
          </div>
        </article>)}
      </div>
    </section>

    <section className="panel customer-panel">
      <div className="panel-head"><div><h3>角色授权</h3><p>给角色勾选可使用的系统权限</p></div></div>
      <div className="permission-list">{roles.map((role, index) => {
        const grants = rolePermissions.filter((grant) => grant.roleId === role.id);
        return <article key={role.id}>
          <div className={`avatar color-${index}`}>{role.name[0]}</div>
          <div><strong>{role.name}</strong><p>{grants.map((grant) => permissions.find((permission) => permission.id === grant.permissionId)?.name).filter(Boolean).join("、") || "尚未配置权限"}</p></div>
          <span>{users.filter((user) => user.roleId === role.id).length} 人 · {grants.length} 项权限</span>
          <button onClick={() => openRole(role)}>配置权限</button>
        </article>;
      })}</div>
    </section>

    {editingRole && <div className="modal-backdrop"><form className="modal permission-modal" onSubmit={saveRole}>
      <div className="modal-head"><div><span className="eyebrow">角色权限</span><h2>{editingRole.name}</h2></div><button type="button" onClick={() => setEditingRole(null)}><Icon name="close" size={16}/></button></div>
      <div className="permission-checkboxes">{permissions.map((permission) => <label key={permission.id}><input type="checkbox" checked={selected.includes(permission.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, permission.id] : current.filter((item) => item !== permission.id))}/><span><strong>{permission.name}</strong><small>{permission.id}</small></span></label>)}</div>
      {error && <div className="login-error">{error}</div>}
      <div className="modal-actions"><button type="button" onClick={() => setEditingRole(null)}>取消</button><button className="primary" type="submit">保存权限</button></div>
    </form></div>}

    {editingPermission && <div className="modal-backdrop"><form className="modal permission-modal" onSubmit={savePermission}>
      <div className="modal-head"><div><span className="eyebrow">权限资料</span><h2>{editingPermission === "new" ? "创建权限" : "编辑权限"}</h2></div><button type="button" onClick={() => setEditingPermission(null)}><Icon name="close" size={16}/></button></div>
      <label>权限编码<input value={draft.id} disabled={editingPermission !== "new"} placeholder="例如 customer.export" onChange={(event) => setDraft({ ...draft, id: event.target.value })}/></label>
      <label>权限名称<input value={draft.name} placeholder="例如 导出客户" onChange={(event) => setDraft({ ...draft, name: event.target.value })}/></label>
      <label>权限说明<textarea value={draft.description} placeholder="说明该权限允许执行的操作" onChange={(event) => setDraft({ ...draft, description: event.target.value })}/></label>
      {error && <div className="login-error">{error}</div>}
      <div className="modal-actions"><button type="button" onClick={() => setEditingPermission(null)}>取消</button><button className="primary" type="submit">保存权限</button></div>
    </form></div>}
  </>;
}
