import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSupabaseAdminClient } from "./supabase/server-client";

const cookieName = "crm_session";
const maxAge = 60 * 60 * 24 * 7;

type SessionPayload = { userId: string; exp: number };

function sessionSecret() {
  const secret = process.env.CRM_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("缺少 CRM_SESSION_SECRET 或 SUPABASE_SERVICE_ROLE_KEY");
  return secret;
}

function sign(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

function createToken(userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: Date.now() + maxAge * 1000 } satisfies SessionPayload)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token: string): SessionPayload | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as SessionPayload;
  return parsed.exp > Date.now() ? parsed : null;
}

export async function setCrmSession(userId: string) {
  (await cookies()).set(cookieName, createToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
}

export async function clearCrmSession() {
  (await cookies()).delete(cookieName);
}

export async function getCrmSessionUser() {
  const token = (await cookies()).get(cookieName)?.value;
  const session = token ? verifyToken(token) : null;
  if (!session) return null;
  const supabase = getSupabaseAdminClient();
  const { data: profile, error } = await supabase
    .from("users")
    .select("id,username,display_name,role_id,team_name,is_active")
    .eq("id", session.userId)
    .maybeSingle();
  if (error || !profile?.is_active) return null;
  const { data: grants, error: grantsError } = await supabase
    .from("role_permissions")
    .select("permission_id")
    .eq("role_id", profile.role_id);
  if (grantsError) throw grantsError;
  return { ...profile, permissions: grants.map((grant) => grant.permission_id) };
}
