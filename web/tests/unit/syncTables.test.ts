import { describe, expect, it } from "vitest";
import { TABLES, allTableRows, auditInsertRows, metaValue, rowsForStore } from "../../src/lib/sync/tables";
import { seed } from "../../src/lib/store/seed";
import { normalizeDb } from "../../src/lib/store/createStore";

describe("sync tables", () => {
  it("registers the master, demand and inbound tables in push order", () => {
    expect(TABLES.map((t) => t.name)).toEqual([
      "m_supplier", "m_brand", "fg_master", "materials", "m_customer", "m_formula",
      "m_formula_lab", "m_formula_stab", "m_formula_machine", "m_packaging", "m_mixer", "boms",
      "t_sales_order", "t_purchase_req", "t_calloff", "t_work_order_bulk",
      "t_purchase_order", "t_inventory_lot", "t_inventory_txn", "t_staging", "sims", "requests",
    ]);
  });

  it("round-trips purchase orders with supplier_id and null eta", () => {
    const po = {
      id: "PO-1", poNo: "PO/XII/2026/001", prId: "PR-1", supplier: "PT Kimia", supplierId: "",
      materialCode: "RM-1001", materialName: "Aqua", qty: 10, receivedQty: 0, unitPrice: 0,
      unit: "kg", leadDays: 7, eta: "", status: "Open", note: "",
    };
    const t = TABLES.find((x) => x.name === "t_purchase_order")!;
    const row = t.toRow(po);
    expect(row).toMatchObject({ po_no: "PO/XII/2026/001", supplier_id: null, eta: null, lead_days: 7 });
    expect(t.fromRow(row)).toMatchObject({ poNo: "PO/XII/2026/001", supplierId: "", eta: "", status: "Open" });
  });

  it("round-trips lots, ledger txns and staging rows", () => {
    const lot = {
      id: "LOT-1", lotNo: "CIKC001", materialCode: "RM-1001", materialName: "Aqua", poId: "PO-1",
      qty: 100, qtyReceived: 100, uom: "gr", receivedAt: "2026-12-01", coaRef: "", halalRef: "",
      msdsRef: "", expiry: "", status: "Quarantine", note: "",
    };
    const lotT = TABLES.find((x) => x.name === "t_inventory_lot")!;
    const lotRow = lotT.toRow(lot);
    expect(lotRow).toMatchObject({ lot_no: "CIKC001", expiry: null, received_at: "2026-12-01" });
    expect(lotT.fromRow(lotRow)).toMatchObject({ lotNo: "CIKC001", expiry: "", status: "Quarantine" });

    const txn = {
      id: "TXN-1", txnType: "ISSUE", materialCode: "RM-1001", materialName: "Aqua", lotId: "LOT-1",
      woId: "", qty: -100, uom: "gr", refType: "STAGING", refId: "STG-1", note: "", txnAt: "2026-12-07 10:00:00",
    };
    const txnT = TABLES.find((x) => x.name === "t_inventory_txn")!;
    const txnRow = txnT.toRow(txn);
    expect(txnRow).toMatchObject({ txn_type: "ISSUE", lot_id: "LOT-1", wo_id: null, qty: -100 });
    expect(txnT.fromRow(txnRow)).toMatchObject({ txnType: "ISSUE", refType: "STAGING", qty: -100 });

    const stg = {
      id: "STG-1", stagingNo: "STG/XII/2026/001", docType: "FR-PP-04", woId: "", campaignNo: "",
      fgId: "", materialCode: "RM-1001", materialName: "Aqua", lotId: "LOT-1", lotNo: "CIKC001",
      qty: 100, uom: "gr", status: "Reserved", weighedBy: "", weighedAt: "", note: "",
    };
    const stgT = TABLES.find((x) => x.name === "t_staging")!;
    const stgRowOut = stgT.toRow(stg);
    expect(stgRowOut).toMatchObject({ staging_no: "STG/XII/2026/001", doc_type: "FR-PP-04", wo_id: null, fg_id: null });
    expect(stgT.fromRow(stgRowOut)).toMatchObject({ stagingNo: "STG/XII/2026/001", lotId: "LOT-1", status: "Reserved" });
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
