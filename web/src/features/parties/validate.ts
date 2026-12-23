export function partyError(
  rec: { id: string; name: string },
  existing: { id: string }[],
  isNew: boolean,
): string | null {
  if (!rec.id.trim() || !rec.name.trim()) return "Code and name are required";
  if (isNew && existing.some((x) => String(x.id) === rec.id.trim())) return "Code already exists";
  return null;
}

export function nextSupplierCode(existingIds: string[]): string {
  let max = 0;
  for (const id of existingIds) {
    const m = /^SUP-(\d+)$/.exec(String(id).trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `SUP-${String(max + 1).padStart(4, "0")}`;
}

export function nextCustomerCode(existingIds: string[]): string {
  let max = 0;
  for (const id of existingIds) {
    const m = /^CUST-(\d+)$/.exec(String(id).trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `CUST-${String(max + 1).padStart(3, "0")}`;
}

export function nextFormulatorCode(existingIds: string[]): string {
  let max = 0;
  for (const id of existingIds) {
    const m = /^FRM-(\d+)$/.exec(String(id).trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `FRM-${String(max + 1).padStart(3, "0")}`;
}
