export const routePermissions: Record<string, string> = {
  "/my-customers": "customer.view",
  "/customers": "customer.view",
  "/important-customers": "customer.view",
  "/reassign-customers": "customer.assign",
  "/team-customers": "customer.assign",
  "/team-important-customers": "customer.assign",
  "/team-reassign-customers": "customer.assign",
  "/open-sea-customers": "customer.view",
  "/public-pool": "customer.view",
  "/dashboard": "sales.report",
  "/customers/manage": "customer.edit",
  "/customers/import": "customer.import",
  "/follow-ups": "followup.view",
  "/sales-analysis": "sales.report",
  "/employees": "employee.manage",
  "/assignment-settings": "customer.assign",
  "/customer-flow-settings": "customer.assign",
  "/reminder-settings": "followup.view",
  "/channel-sources": "customer.assign",
  "/products": "product.manage",
  "/knowledge": "permission.manage",
  "/permissions": "permission.manage",
  "/operation-guide": "customer.view",
  "/reminders": "followup.view",
  "/leak-follow-stats": "followup.view",
  "/demo": "customer.view",
};

const routeRoles: Record<string, string[]> = {
  "/reassign-customers": ["manager", "admin", "boss"],
  "/team-customers": ["manager", "admin", "boss"],
  "/team-important-customers": ["manager", "admin", "boss"],
  "/team-reassign-customers": ["manager", "admin", "boss"],
  "/public-pool": ["manager", "admin", "boss"],
  "/dashboard": ["admin", "boss"],
  "/sales-analysis": ["admin", "boss"],
  "/employees": ["manager", "admin", "boss"],
  "/assignment-settings": ["manager", "admin", "boss"],
  "/customer-flow-settings": ["manager", "admin", "boss"],
  "/reminder-settings": ["manager", "admin", "boss"],
  "/channel-sources": ["manager", "admin", "boss"],
  "/permissions": ["admin", "boss"],
  "/products": ["admin", "boss"],
  "/knowledge": ["admin", "boss"],
  "/customers/import": ["manager", "admin", "boss"],
};

export function requiredPermissionForPath(pathname: string) {
  if (pathname.startsWith("/customers/") && !["/customers/manage", "/customers/import"].includes(pathname)) return "customer.view";
  return routePermissions[pathname];
}

export function roleCanAccessPath(pathname: string, roleId: string) {
  return !routeRoles[pathname] || routeRoles[pathname].includes(roleId);
}
