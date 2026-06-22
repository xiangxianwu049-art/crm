async function adminRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "操作失败");
  return result;
}

export function createEmployee(input: {
  displayName: string; username: string; password: string; teamName: string; roleId: string; managerUsername?: string;
}) {
  return adminRequest<{ ok: true; id: string; username: string }>("/api/employees", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function resetEmployeePassword(id: string, password: string) {
  return adminRequest<{ ok: true }>(`/api/employees/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ action: "reset-password", password }),
  });
}

export function setEmployeeActive(id: string, active: boolean) {
  return adminRequest<{ ok: true }>(`/api/employees/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ action: "set-active", active }),
  });
}

export function deleteEmployee(id: string) {
  return adminRequest<{ ok: true }>(`/api/employees/${id}`, { method: "DELETE" });
}

export function setRolePermissions(id: string, permissionIds: string[]) {
  return adminRequest<{ ok: true }>(`/api/roles/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ permissionIds }),
  });
}

export function createPermission(input: { id: string; name: string; description: string }) {
  return adminRequest<{ ok: true }>("/api/permissions", { method: "POST", body: JSON.stringify(input) });
}

export function updatePermission(id: string, input: { name: string; description: string }) {
  return adminRequest<{ ok: true }>(`/api/permissions/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deletePermission(id: string) {
  return adminRequest<{ ok: true }>(`/api/permissions/${encodeURIComponent(id)}`, { method: "DELETE" });
}
