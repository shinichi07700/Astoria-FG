import type { Customer, SalesRep } from "./store/types";

export const DEFAULT_SALES_REPS: SalesRep[] = [
  { id: "SLS-001", name: "Mora", active: true },
  { id: "SLS-002", name: "Rizky", active: true },
  { id: "SLS-003", name: "Cynthia", active: true },
  { id: "SLS-004", name: "Dewi", active: true },
  { id: "SLS-005", name: "Andrean", active: true },
];

export function nextSalesCode(existingIds: string[]): string {
  let max = 0;
  for (const id of existingIds) {
    const m = /^SLS-(\d+)$/.exec(String(id).trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `SLS-${String(max + 1).padStart(3, "0")}`;
}

export function parseSalesNames(value: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(value ?? "").split(/[;,]/)) {
    const trimmed = part.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

export function joinSalesNames(names: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out.join("; ");
}

export function sortSalesIds(ids: string[], reps: SalesRep[]): string[] {
  const rank = new Map(reps.map((r, i) => [r.id, i]));
  return [...new Set(ids)].sort((a, b) => {
    const ra = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb || a.localeCompare(b);
  });
}

export function salesNamesFor(customer: Pick<Customer, "salesIds" | "sales">, reps: SalesRep[]): string[] {
  const byId = new Map(reps.map((r) => [r.id, r.name.trim()]));
  const fromIds = sortSalesIds(customer.salesIds ?? [], reps)
    .map((id) => byId.get(id) || id)
    .filter(Boolean);
  if (fromIds.length) return fromIds;
  return parseSalesNames(customer.sales || "");
}

export function salesDisplay(customer: Pick<Customer, "salesIds" | "sales">, reps: SalesRep[]): string {
  return joinSalesNames(salesNamesFor(customer, reps));
}
