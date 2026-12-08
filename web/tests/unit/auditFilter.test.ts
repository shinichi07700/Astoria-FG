import { describe, expect, it } from "vitest";
import { filterAudit } from "../../src/features/audit/filter";
import type { AuditEntry } from "../../src/lib/store/types";

const rows: AuditEntry[] = [
  { ts: "2026-12-07 09:00:00", user: "sari@astoriaprima.co.id", role: "Admin", action: "RECODE", entity: "Master F/G", detail: "A -> B" },
  { ts: "2026-12-07 10:00:00", user: "dewi@astoriaprima.co.id", role: "PPIC", action: "CREATE", entity: "Sales Order", detail: "SO/1" },
  { ts: "2026-12-07 11:00:00", user: "sari@astoriaprima.co.id", role: "Admin", action: "UPDATE", entity: "Settings", detail: "user Sari" },
];

describe("audit filter", () => {
  it("returns everything for an empty query", () => {
    expect(filterAudit(rows, "")).toBe(rows);
    expect(filterAudit(rows, "   ")).toBe(rows);
  });

  it("matches across every column, case-insensitively", () => {
    expect(filterAudit(rows, "recode")).toHaveLength(1);
    expect(filterAudit(rows, "SARI")).toHaveLength(2);
    expect(filterAudit(rows, "so/1")).toHaveLength(1);
    expect(filterAudit(rows, "admin")).toHaveLength(2);
  });

  it("returns nothing when there is no match", () => {
    expect(filterAudit(rows, "warehouse")).toEqual([]);
  });
});
