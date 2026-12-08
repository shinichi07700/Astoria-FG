import type { AuditEntry } from "../../lib/store/types";

export function filterAudit(rows: AuditEntry[], q: string): AuditEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter((a) =>
    `${a.ts} ${a.user} ${a.role} ${a.action} ${a.entity} ${a.detail}`.toLowerCase().includes(needle));
}
