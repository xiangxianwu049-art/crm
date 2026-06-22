"use client";

import { useEffect, useState } from "react";
import { DirectoryPermission, DirectoryRole, DirectoryUser, fetchDirectory, RolePermission } from "./crm-repository";
import { isSupabaseConfigured, reportSupabaseError } from "./client";

export function useDirectory() {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [roles, setRoles] = useState<DirectoryRole[]>([]);
  const [permissions, setPermissions] = useState<DirectoryPermission[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermission[]>([]);
  const [hierarchyReady, setHierarchyReady] = useState(true);

  async function refresh() {
    if (!isSupabaseConfigured()) return;
    await fetchDirectory().then((directory) => {
      setUsers(directory.users);
      setRoles(directory.roles);
      setPermissions(directory.permissions);
      setRolePermissions(directory.rolePermissions);
      setHierarchyReady(directory.hierarchyReady);
    });
  }

  useEffect(() => {
    void refresh().catch((error) => reportSupabaseError("读取员工与角色失败", error));
  }, []);

  return { users, roles, permissions, rolePermissions, hierarchyReady, refresh };
}
