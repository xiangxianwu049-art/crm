const optionalCustomerColumns = new Set([
  "owner_id",
  "team_name",
  "reassign_reason",
  "created_by",
  "current_owner_assigned_at",
  "current_owner_assigned_by",
  "current_owner_followed_at",
]);

export function getMissingOptionalCustomerColumn(error: { message?: string } | null) {
  const match = error?.message?.match(/Could not find the '([^']+)' column of 'customers'/);
  const column = match?.[1];
  return column && optionalCustomerColumns.has(column) ? column : null;
}

export function omitCustomerColumn<T extends object>(payload: T, column: string) {
  const next = { ...payload } as Record<string, unknown>;
  delete next[column];
  return next as T;
}
