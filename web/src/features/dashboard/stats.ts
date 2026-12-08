import { Engine } from "../../lib/engine";
import type { AuditEntry, Bom, Fg, Material } from "../../lib/store/types";

export interface DashCounts { Aktif: number; "Pending BPOM": number; "Non Aktif": number }
export interface WatchRow { fg: Fg; days: number }
export interface ReadinessRow { fg: Fg; units: number; constraint: Material | null }

export function statusCounts(fgs: Fg[]): DashCounts {
  const counts: DashCounts = { Aktif: 0, "Pending BPOM": 0, "Non Aktif": 0 };
  fgs.forEach((f) => {
    const key = f.status as keyof DashCounts;
    counts[key] = (counts[key] || 0) + 1;
  });
  return counts;
}

export function uniqueCodeCount(fgs: Fg[], key: "ffs" | "fps"): number {
  const seen: Record<string, 1> = {};
  fgs.forEach((f) => { if (f[key]) seen[f[key]] = 1; });
  return Object.keys(seen).length;
}

export function expiryWatch(fgs: Fg[], todayISO: string, limit = 6): WatchRow[] {
  const today = Engine.parseDate(todayISO)?.getTime() ?? 0;
  return fgs
    .filter((f) => f.tglExpire && Engine.parseDate(f.tglExpire))
    .map((f) => ({
      fg: f,
      days: Math.floor(((Engine.parseDate(f.tglExpire)?.getTime() ?? 0) - today) / 86400000),
    }))
    .sort((a, b) => a.days - b.days)
    .slice(0, limit);
}

export function readiness(
  boms: Bom[],
  fgById: (id: string) => Fg | null,
  matMap: Record<string, Material>,
): ReadinessRow[] {
  const rows: ReadinessRow[] = [];
  boms.forEach((b) => {
    const fg = fgById(b.fgId);
    if (!fg) return;
    let cap = Infinity;
    let constraint: Material | null = null;
    b.items.forEach((it) => {
      const m = matMap[it.materialCode];
      if (!m) return;
      const per = (Number(it.qtyPerUnit) || 0) * (1 + (Number(it.lossPct) || 0) / 100);
      if (per <= 0) return;
      const units = Math.floor((Number(m.stockQty) || 0) / per);
      if (units < cap) { cap = units; constraint = m; }
    });
    rows.push({ fg, units: cap === Infinity ? 0 : cap, constraint });
  });
  return rows;
}

export function zeroStock(materials: Material[]): Material[] {
  return materials.filter((m) => (Number(m.stockQty) || 0) <= 0);
}

export function feedEntries(
  audit: AuditEntry[],
  canSee: (entity: string) => boolean,
  limit = 6,
): AuditEntry[] {
  return audit.filter((a) => canSee(a.entity)).slice(0, limit);
}
