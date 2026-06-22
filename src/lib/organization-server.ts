import { getSupabaseAdminClient } from "./supabase/server-client";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdminClient>;

export type OrganizationUser = {
  username: string;
  display_name: string;
  role_id: string;
  team_name: string | null;
};

export type ScopedCustomer = {
  owner: string | null;
  pool: string;
  team_name: string | null;
};

export function isMissingManagerUsername(error: { code?: string; message?: string } | null) {
  return error?.code === "42703" || Boolean(error?.message?.includes("manager_username"));
}

export function ownsCustomer(customer: Pick<ScopedCustomer, "owner">, user: Pick<OrganizationUser, "username" | "display_name">) {
  return Boolean(customer.owner && [user.username, user.display_name].includes(customer.owner));
}

export function isTeamReassignCustomer(customer: ScopedCustomer, user: Pick<OrganizationUser, "team_name">) {
  return customer.pool === "reassign"
    && (customer.team_name || "未分组") === (user.team_name || "未分组");
}

export function isCustomerVisibleToUser(
  customer: ScopedCustomer,
  user: OrganizationUser,
  directReports: Set<string>,
  options: { includeOpenSea?: boolean; includeTeamReassign?: boolean } = {},
) {
  if (user.role_id === "admin" || user.role_id === "boss") return true;
  if (ownsCustomer(customer, user)) return true;
  if (options.includeOpenSea && customer.pool === "openSea") return true;
  if (user.role_id !== "manager") return false;
  if (customer.owner && directReports.has(customer.owner)) return true;
  return Boolean(options.includeTeamReassign && isTeamReassignCustomer(customer, user));
}

export function isCustomerManageableByUser(customer: ScopedCustomer, user: OrganizationUser, directReports: Set<string>) {
  return isCustomerVisibleToUser(customer, user, directReports, { includeTeamReassign: true });
}

export async function getDirectReportUsernames(supabase: SupabaseAdmin, managerUsername: string, teamName: string | null) {
  const direct = await supabase.from("users").select("username").eq("manager_username", managerUsername).eq("is_active", true);
  if (!direct.error) return new Set((direct.data || []).map((user) => user.username));
  if (!isMissingManagerUsername(direct.error)) throw direct.error;
  const legacy = await supabase.from("users").select("username").eq("team_name", teamName || "未分组").eq("role_id", "sales").eq("is_active", true);
  if (legacy.error) throw legacy.error;
  return new Set((legacy.data || []).map((user) => user.username));
}

export async function getAssignmentProfile(supabase: SupabaseAdmin, username: string) {
  const profile = await supabase.from("users").select("id,username,team_name,manager_username").eq("username", username).eq("is_active", true).maybeSingle();
  if (!profile.error) return { profile: profile.data, hierarchyReady: true };
  if (!isMissingManagerUsername(profile.error)) throw profile.error;
  const legacy = await supabase.from("users").select("id,username,team_name").eq("username", username).eq("is_active", true).maybeSingle();
  if (legacy.error) throw legacy.error;
  return { profile: legacy.data ? { ...legacy.data, manager_username: null } : null, hierarchyReady: false };
}

export async function canAssignToUsername(supabase: SupabaseAdmin, user: OrganizationUser, username: string) {
  const result = await getAssignmentProfile(supabase, username);
  if (!result.profile) return { allowed: false, profile: null, hierarchyReady: result.hierarchyReady };
  if (user.role_id === "admin" || user.role_id === "boss") {
    return { allowed: true, profile: result.profile, hierarchyReady: result.hierarchyReady };
  }
  if (user.role_id !== "manager") {
    return { allowed: result.profile.username === user.username, profile: result.profile, hierarchyReady: result.hierarchyReady };
  }
  const allowed = result.profile.username === user.username
    || (result.hierarchyReady
      ? result.profile.manager_username === user.username
      : result.profile.team_name === user.team_name);
  return { allowed, profile: result.profile, hierarchyReady: result.hierarchyReady };
}

export async function canManageCustomer(supabase: SupabaseAdmin, user: OrganizationUser, customer: ScopedCustomer) {
  if (user.role_id === "admin" || user.role_id === "boss") return true;
  if (ownsCustomer(customer, user)) return true;
  if (user.role_id !== "manager") return false;
  if (isTeamReassignCustomer(customer, user)) return true;
  if (!customer.owner) return false;
  const owner = await getAssignmentProfile(supabase, customer.owner);
  if (!owner.profile) return false;
  return owner.hierarchyReady
    ? owner.profile.manager_username === user.username
    : owner.profile.team_name === user.team_name;
}
