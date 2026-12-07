import { describe, expect, it } from "vitest";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import type { Db } from "../../src/lib/store/types";
import { cloudIsEmpty, mergeCloud, pullAllRows, type Rows } from "../../src/lib/sync/pull";
import { TABLES } from "../../src/lib/sync/tables";
import { parseFilter } from "../../src/lib/sync/transport";

function cloudRows(db: Db): Rows {
  const rows: Rows = {};
  for (const t of TABLES) {
    rows[t.name] = ((db as unknown as Record<string, Record<string, unknown>[]>)[t.store] ?? []).map(t.toRow);
  }
  const boms = TABLES.find((t) => t.name === "boms")!;
  rows.bom_lines = db.boms.flatMap((b) => boms.children![0].flatten(b as unknown as Record<string, unknown>));
  rows.audit_log = [];
  rows.meta_kv = [];
  return rows;
}

describe("parseFilter", () => {
  it("parses in-lists with escaped quotes", () => {
    expect(parseFilter('id=in.("A1","B""2")')).toEqual({ col: "id", op: "in", values: ["A1", 'B"2'] });
  });
  it("parses not.is.null and equality", () => {
    expect(parseFilter("bom_id=not.is.null")).toEqual({ col: "bom_id", op: "notnull" });
    expect(parseFilter("key=eq.app")).toEqual({ col: "key", op: "eq", values: ["app"] });
  });
});

describe("pullAllRows", () => {
  it("reads every table, orders BOM lines and caps the audit page", async () => {
    const calls: string[] = [];
    const read = {
      async selectAll(table: string, opts?: { order?: string; limit?: number }) {
        calls.push(`${table}|${opts?.order ?? ""}|${opts?.limit ?? ""}`);
        return [];
      },
    };
    const rows = await pullAllRows(read);
    expect(calls).toContain("bom_lines|bom_id,sort|");
    expect(calls).toContain("audit_log|id.desc|1000");
    expect(Object.keys(rows)).toContain("meta_kv");
    expect(cloudIsEmpty(rows)).toBe(true);
  });
});

describe("mergeCloud", () => {
  it("treats the cloud as authoritative", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    rows.fg_master = rows.fg_master.map((r) =>
      r.id === local.fgs[0].id ? { ...r, deskripsi: "FROM CLOUD" } : r);
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [] });
    expect(merged.fgs.find((f) => f.id === local.fgs[0].id)!.deskripsi).toBe("FROM CLOUD");
  });

  it("keeps an unsynced local row ahead of the cloud copy", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const extra = { ...local.fgs[0], id: "NEW|ROW", kodeFG: "NEW-ROW", deskripsi: "LOCAL ONLY" };
    local.fgs.unshift(extra);
    const merged = mergeCloud({
      local, rows, auditQueue: 0,
      pending: [{ table: "fg_master", key: "NEW|ROW", op: "upsert" }],
    });
    expect(merged.fgs[0].deskripsi).toBe("LOCAL ONLY");
    expect(merged.fgs).toHaveLength(local.fgs.length);
  });

  it("drops cloud rows that are pending delete", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const gone = local.fgs[0].id;
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [{ table: "fg_master", key: gone, op: "delete" }] });
    expect(merged.fgs.some((f) => f.id === gone)).toBe(false);
  });

  it("prepends queued local audit entries and applies meta_kv", () => {
    const local = normalizeDb(seed());
    local.audit.unshift({ ts: "2026-12-07 08:00:00", user: "local@x", role: "PPIC", action: "QUEUED", entity: "E", detail: "d" });
    const rows = cloudRows(local);
    rows.meta_kv = [{ key: "app", value: { seq: { bom: 4 }, expWarnDays: 60, company: "PT ASTORIA PRIMA" } }];
    const merged = mergeCloud({ local, rows, auditQueue: 1, pending: [] });
    expect(merged.audit[0]).toMatchObject({ action: "QUEUED", ts: "2026-12-07 08:00:00" });
    expect(merged.meta.seq.bom).toBe(4);
    expect(merged.meta.expWarnDays).toBe(60);
  });

  it("rebuilds nested BOM items from bom_lines", () => {
    const local = normalizeDb(seed());
    const rows = cloudRows(local);
    const bom = local.boms[0];
    rows.bom_lines = rows.bom_lines.slice().reverse();
    const merged = mergeCloud({ local, rows, auditQueue: 0, pending: [] });
    const items = merged.boms.find((b) => b.id === bom.id)!.items;
    expect(items.map((i) => i.materialCode)).toEqual(bom.items.map((i) => i.materialCode));
  });
});
