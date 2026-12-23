import {
  PERM_KEYS,
  type NonAdminRole,
  type PermKey,
  type PermLevel,
  type PermMap,
} from "../../lib/permissions";

export function demoteBlocked(
  rows: { id: string; role: string }[],
  id: string,
  nextRole: string,
): boolean {
  const target = rows.find((r) => r.id === id);
  if (!target || target.role !== "Admin" || nextRole === "Admin") return false;
  return !rows.some((r) => r.id !== id && r.role === "Admin");
}

export function diffMatrix(
  saved: Partial<Record<NonAdminRole, PermMap>>,
  draft: Partial<Record<NonAdminRole, PermMap>>,
): { role: NonAdminRole; perm_key: PermKey; level: PermLevel }[] {
  const out: { role: NonAdminRole; perm_key: PermKey; level: PermLevel }[] = [];
  for (const role of Object.keys(draft) as NonAdminRole[]) {
    const dMap = draft[role];
    const sMap = saved[role];
    if (!dMap) continue;
    for (const k of PERM_KEYS) {
      if (!sMap || sMap[k] !== dMap[k]) out.push({ role, perm_key: k, level: dMap[k] });
    }
  }
  return out;
}

export function diffUserOverrides(
  saved: Partial<Record<PermKey, PermLevel>>,
  draft: Partial<Record<PermKey, PermLevel>>,
): { upserts: { perm_key: PermKey; level: PermLevel }[]; deleteKeys: PermKey[] } {
  const upserts: { perm_key: PermKey; level: PermLevel }[] = [];
  const deleteKeys: PermKey[] = [];
  for (const k of PERM_KEYS) {
    const prev = saved[k];
    const next = draft[k];
    if (prev === next) continue;
    if (next === undefined) deleteKeys.push(k);
    else upserts.push({ perm_key: k, level: next });
  }
  return { upserts, deleteKeys };
}

export function countDeptLevels(map: PermMap): { write: number; view: number; none: number } {
  let write = 0;
  let view = 0;
  let none = 0;
  for (const k of PERM_KEYS) {
    if (map[k] === "write") write += 1;
    else if (map[k] === "view") view += 1;
    else none += 1;
  }
  return { write, view, none };
}

