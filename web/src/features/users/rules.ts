export function demoteBlocked(
  rows: { id: string; role: string }[],
  id: string,
  nextRole: string,
): boolean {
  const target = rows.find((r) => r.id === id);
  if (!target || target.role !== "Admin" || nextRole === "Admin") return false;
  return !rows.some((r) => r.id !== id && r.role === "Admin");
}
