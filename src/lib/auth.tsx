"use client";

import { createContext, useContext, useEffect, useState } from "react";

export type Role = "老板" | "管理员" | "销售主管" | "销售员";
export type User = { id: string; username: string; name: string; role: Role; roleId: string; teamName: string; permissions: string[] };
export type LoginResult = { ok: true } | { ok: false; message: string };

export const roleLabels: Record<Role, string> = {
  "老板": "老板", "管理员": "管理员", "销售主管": "主管", "销售员": "销售",
};

const roleMap: Record<string, Role> = {
  boss: "老板", admin: "管理员", manager: "销售主管", sales: "销售员",
};

type SessionProfile = {
  id: string; username: string; display_name: string; role_id: string; team_name: string | null; permissions: string[];
};

function toUser(profile: SessionProfile): User {
  return {
    id: profile.id,
    username: profile.username,
    name: profile.display_name,
    role: roleMap[profile.role_id] || "销售员",
    roleId: profile.role_id,
    teamName: profile.team_name || "未分组",
    permissions: profile.permissions,
  };
}

const AuthContext = createContext<{
  user: User | null; ready: boolean;
  login: (username: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
}>({ user: null, ready: false, login: async () => ({ ok: false, message: "登录服务尚未初始化。" }), logout: async () => undefined });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetch("/api/auth/session")
      .then(async (response) => response.ok ? response.json() as Promise<{ user: SessionProfile }> : null)
      .then((result) => setUser(result ? toUser(result.user) : null))
      .finally(() => setReady(true));
  }, []);

  async function login(username: string, password: string): Promise<LoginResult> {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const result = await response.json() as { message?: string };
    if (!response.ok) return { ok: false, message: result.message || "账号或密码错误" };
    const session = await fetch("/api/auth/session");
    if (!session.ok) return { ok: false, message: "登录成功，但读取用户会话失败" };
    const profile = await session.json() as { user: SessionProfile };
    setUser(toUser(profile.user));
    return { ok: true };
  }

  async function logout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, ready, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
