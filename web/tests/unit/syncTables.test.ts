import { describe, expect, it } from "vitest";
import { TABLES, allTableRows, auditInsertRows, metaValue, rowsForStore } from "../../src/lib/sync/tables";
import { seed } from "../../src/lib/store/seed";
import { normalizeDb } from "../../src/lib/store/createStore";

describe("sync tables", () => {
  it("registers the master and demand tables in push order", () => {
    expect(TABLES.map((t) => t.name)).toEqual([
      "m_supplier", "m_brand", "fg_master", "materials", "m_customer", "m_formula",
      "m_formula_lab", "m_formula_stab", "m_formula_machine", "m_packaging", "m_mixer", "boms",
      "t_sales_order", "t_purchase_req", "t_calloff", "t_work_order_bulk", "sims", "requests",
    ]);
  });

  it("round-trips an F/G row through snake_case", () => {
    const db = normalizeDb(seed());
    const fg = db.fgs[0];
    const t = TABLES.find((x) => x.name === "fg_master")!;
    const row = t.toRow(fg as unknown as Record<string, unknown>);
    expect(row).toMatchObject({ id: fg.id, kode_fg: fg.kodeFG, brand_id: fg.brandId, size_letter: fg.sizeLetter });
    expect(t.fromRow(row)).toMatchObject({ id: fg.id, kodeFG: fg.kodeFG, app: fg.app });
  });

  it("flattens BOM lines with their sort index", () => {
    const db = normalizeDb(seed());
    const bom = db.boms[0];
    const t = TABLES.find((x) => x.name === "boms")!;
    const lines = t.children![0].flatten(bom as unknown as Record<string, unknown>);
    expect(lines).toHaveLength(bom.items.length);
    expect(lines[0]).toMatchObject({ bom_id: bom.id, sort: 0, material_code: bom.items[0].materialCode });
  });

  it("rebuilds nested BOM items from child rows", () => {
    const db = normalizeDb(seed());
    const bom = db.boms[0];
    const rows = {
      bom_lines: [
        { bom_id: bom.id, sort: 1, section: "KEMAS", material_code: "30200002", qty_per_unit: 1, qty_per_batch: 1000, unit: "pcs", supported_by: "Customer", loss_pct: 0, pct: 0, note: "" },
        { bom_id: bom.id, sort: 0, section: "FORMULA", material_code: "RM-1001", qty_per_unit: 0.09, qty_per_batch: 90, unit: "gr", supported_by: "Astoria", loss_pct: 0, pct: 0, note: "" },
      ],
    };
    const target = { boms: [{ id: bom.id }] } as never;
    TABLES.find((x) => x.name === "boms")!.nest!(target, rows as never);
    const items = (target as { boms: { items: { materialCode: string }[] }[] }).boms[0].items;
    expect(items.map((i) => i.materialCode)).toEqual(["RM-1001", "30200002"]);
  });

  it("selects rows by key and maps every table for a full push", () => {
    const db = normalizeDb(seed());
    const picked = rowsForStore(db, "materials", ["RM-1001"]);
    expect(picked).toHaveLength(1);
    expect(picked[0]).toMatchObject({ code: "RM-1001", stock_qty: 850 });
    const all = allTableRows(db);
    expect(all.find((t) => t.table.name === "fg_master")!.rows).toHaveLength(db.fgs.length);
  });

  it("maps audit rows and the meta_kv payload", () => {
    const db = normalizeDb(seed());
    db.audit.unshift({ ts: "2026-12-07 10:00:00", user: "u@x", role: "QA", action: "X", entity: "E", detail: "d" });
    expect(auditInsertRows(db, 1)).toEqual([{ ts: "2026-12-07 10:00:00", user_name: "u@x", role: "QA", action: "X", entity: "E", detail: "d" }]);
    expect(metaValue(db)).toEqual({ key: "app", value: { seq: db.meta.seq, expWarnDays: db.meta.expWarnDays, company: db.meta.company } });
  });
});
