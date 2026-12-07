export function partyError(
  rec: { id: string; name: string },
  existing: { id: string }[],
  isNew: boolean,
): string | null {
  if (!rec.id.trim() || !rec.name.trim()) return "Code and name are required";
  if (isNew && existing.some((x) => String(x.id) === rec.id.trim())) return "Code already exists";
  return null;
}
