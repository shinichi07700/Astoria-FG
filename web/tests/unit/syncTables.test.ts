import { describe, expect, it } from "vitest";
import { TABLES, allTableRows, auditInsertRows, metaValue, rowsForStore } from "../../src/lib/sync/tables";
import { seed } from "../../src/lib/store/seed";
import { normalizeDb } from "../../src/lib/store/createStore";

describe("sync tables", () => {
  it("registers the master, demand, inbound and execution tables in push order", () => {
    expect(TABLES.map((t) => t.name)).toEqual([
      "m_supplier", "m_brand", "fg_master", "materials", "m_sales", "m_customer", "m_formulator", "m_formula",
      "m_formula_lab", "m_formula_stab", "m_formula_machine", "m_packaging", "m_mixer", "boms",
      "t_customer_po", "t_customer_po_line",
      "t_sales_order", "t_purchase_req", "t_calloff", "t_work_order_bulk",
      "t_purchase_order", "t_inventory_lot", "t_inventory_txn", "t_staging",
      "t_line_clearance", "t_ipc_record", "t_wo_bulk_phase", "t_btip_transfer",
      "t_work_order_pack", "t_release", "t_fg_receipt", "t_delivery_order",
      "t_delivery_line", "t_fg_txn", "sims", "requests",
    ]);
  });

  it("round-trips customer email, sales and sales_ids through snake_case", () => {
    const cust = {
      id: "CUST-001", name: "PT Contoh", address: "Jl. Contoh 1", pic: "Bu Ani",
      contact: "0812-0000-0000", email: "ani@contoh.co.id", sales: "Mora; Dewi",
      salesIds: ["SLS-001", "SLS-004"], terms: "Net 30",
    };
    const t = TABLES.find((x) => x.name === "m_customer")!;
    const row = t.toRow(cust);
    expect(row).toMatchObject({ id: "CUST-001", email: "ani@contoh.co.id", sales: "Mora; Dewi", sales_ids: ["SLS-001", "SLS-004"] });
    expect(t.fromRow(row)).toMatchObject({ email: "ani@contoh.co.id", sales: "Mora; Dewi", salesIds: ["SLS-001", "SLS-004"] });
    expect(t.fromRow({ id: "CUST-002", name: "Lama" })).toMatchObject({ email: "", sales: "", salesIds: [] });
  });

  it("round-trips brand customers as customer_ids with legacy customer_id fallback", () => {
    const t = TABLES.find((x) => x.name === "m_brand")!;
    const row = t.toRow({ id: "ELV", name: "Elvicto", customerId: "CUST-003", customerIds: ["CUST-003", "CUST-024"] });
    expect(row).toMatchObject({ id: "ELV", name: "Elvicto", customer_id: "CUST-003", customer_ids: ["CUST-003", "CUST-024"] });
    expect(t.fromRow(row)).toMatchObject({ customerId: "CUST-003", customerIds: ["CUST-003", "CUST-024"] });
    expect(t.fromRow({ id: "MSL", name: "Marieskinlian", customer_id: "CUST-014" }))
      .toMatchObject({ customerId: "CUST-014", customerIds: ["CUST-014"] });
    expect(t.fromRow({ id: "NEW", name: "Baru" })).toMatchObject({ customerId: "", customerIds: [] });
  });

  it("normalizes legacy brands without customerIds into the array shape", () => {
    const db = normalizeDb({ ...seed(), brands: [{ id: "MSL", name: "Marieskinlian", customerId: "CUST-MSL" } as never] });
    expect(db.brands[0]).toMatchObject({ id: "MSL", customerId: "CUST-MSL", customerIds: ["CUST-MSL"] });
  });

  it("round-trips customer PO headers, lines and the SO po_line_id link", () => {
    const poT = TABLES.find((x) => x.name === "t_customer_po")!;
    const po = { id: "CPO-1", poNo: "PO-MSL-0042", customerId: "CUST-MSL", poDate: "", status: "Open", note: "", createdBy: "mkt@x" };
    expect(poT.toRow(po)).toEqual({
      id: "CPO-1", po_no: "PO-MSL-0042", customer_id: "CUST-MSL", po_date: null,
      status: "Open", note: "", created_by: "mkt@x",
    });
    expect(poT.fromRow(poT.toRow(po))).toEqual(po);
    const lineT = TABLES.find((x) => x.name === "t_customer_po_line")!;
    const ln = { id: "CPL-1", poId: "CPO-1", lineNo: 1, fgId: "FG-1", kodeBarang: "MSLSKLQ001A01", qty: 10000, deliveryDate: "2026-02-15", note: "" };
    expect(lineT.toRow(ln)).toEqual({
      id: "CPL-1", po_id: "CPO-1", line_no: 1, fg_id: "FG-1", kode_barang: "MSLSKLQ001A01",
      qty: 10000, delivery_date: "2026-02-15", note: "",
    });
    expect(lineT.fromRow(lineT.toRow(ln))).toEqual(ln);
    const soT = TABLES.find((x) => x.name === "t_sales_order")!;
    expect(soT.toRow({ id: "SO-1", poLineId: "CPL-1" })).toMatchObject({ po_line_id: "CPL-1" });
    expect(soT.toRow({ id: "SO-2" })).toMatchObject({ po_line_id: null });
    expect(soT.fromRow({ id: "SO-2" })).toMatchObject({ poLineId: "" });
  });

  it("round-trips sales reps through snake_case", () => {
    const t = TABLES.find((x) => x.name === "m_sales")!;
    const row = t.toRow({ id: "SLS-001", name: "Mora", active: true });
    expect(row).toEqual({ id: "SLS-001", name: "Mora", active: true });
    expect(t.fromRow({ id: "SLS-002", name: "Rizky", active: false })).toEqual({ id: "SLS-002", name: "Rizky", active: false });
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

  it("round-trips packaging FPS fields, revision 0, structured variants and print positions", () => {
    const t = TABLES.find((x) => x.name === "m_packaging")!;
    const pkg = {
      id: "10040300", customerId: "CUST-MSL", urutanVarian: 0, productName: "Rapunzel Serum",
      volumeMl: 6, fillTolPct: 2, revisi: 0, inkjetSyntax: "Exp MM YYYY", note: "",
      variants: [{ name: "01 Coral", na: "NA18241200001" }],
      container: ["Botol", "Wiper"], machines: ["Inkjet"], steps: [{ step: "Fill", param: "6 mL" }],
      storageTemp: "15-30 C", mboxQty: 200, fillMinMl: 5.88, fillMaxMl: 6.12, lines: [],
      fpsDocNo: "CFPSBA-001-00", docDate: "2025-11-28", bulkStatus: "Bulk dari Astoria",
      sourceDocName: "rapunzel.pdf",
      printPositions: [{
        id: "pp-1", caption: "Bottom sticker", variant: "01 Coral",
        storagePath: "10040300/pp-1.png", fileName: "bottom.png", contentType: "image/png", sizeBytes: 1200,
      }],
    };
    const row = t.toRow(pkg);
    expect(row).toMatchObject({
      id: "10040300", revisi: 0, fps_doc_no: "CFPSBA-001-00", doc_date: "2025-11-28",
      bulk_status: "Bulk dari Astoria", source_doc_name: "rapunzel.pdf",
      variants: [{ name: "01 Coral", na: "NA18241200001" }],
    });
    expect(t.fromRow(row)).toMatchObject({
      id: "10040300", revisi: 0, fpsDocNo: "CFPSBA-001-00", docDate: "2025-11-28",
      bulkStatus: "Bulk dari Astoria", sourceDocName: "rapunzel.pdf",
      variants: [{ name: "01 Coral", na: "NA18241200001" }],
      printPositions: pkg.printPositions,
    });
    expect(t.fromRow({ id: "LEGACY", variants: ["Shade A", "Shade B"], revisi: 0 })).toMatchObject({
      revisi: 0,
      variants: [{ name: "Shade A", na: "" }, { name: "Shade B", na: "" }],
      printPositions: [],
    });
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

  it("round-trips QA and execution rows through snake_case", () => {
    const lc = {
      id: "LC-1", clearanceNo: "LC/XII/2026/001", clearanceType: "FR-QA-22", woType: "Pack",
      woId: "WOP-1", woRef: "WOP/XII/2026/001", campaignNo: "CMP-XII-2026-01",
      checklist: [{ item: "Area clean", ok: true, note: "" }], status: "Passed",
      qcSigner: "qa@x", qcTime: "2026-12-07 10:00:00", note: "",
    };
    const lcT = TABLES.find((x) => x.name === "t_line_clearance")!;
    const lcRowOut = lcT.toRow(lc);
    expect(lcRowOut).toMatchObject({ clearance_no: "LC/XII/2026/001", clearance_type: "FR-QA-22", wo_type: "Pack", status: "Passed" });
    expect((lcRowOut.checklist as { ok: boolean }[])[0].ok).toBe(true);
    expect(lcT.fromRow(lcRowOut)).toMatchObject({ clearanceType: "FR-QA-22", woType: "Pack", qcSigner: "qa@x" });

    const ipc = {
      id: "IPC-1", ipcNo: "IPC/XII/2026/001", ipcType: "FR-QA-25", woId: "WO-1", woRef: "X",
      campaignNo: "C", fgId: "MSLSKLQ001A01",
      checks: [{ param: "ph", value: 5.5, unit: "pH", min: 5, max: 6, pass: true }],
      result: "Pass", inspector: "qa@x", recordedAt: "2026-12-07 10:00:00", note: "",
    };
    const ipcT = TABLES.find((x) => x.name === "t_ipc_record")!;
    const ipcRowOut = ipcT.toRow(ipc);
    expect(ipcRowOut).toMatchObject({ ipc_no: "IPC/XII/2026/001", fg_id: "MSLSKLQ001A01", result: "Pass" });
    expect(ipcT.fromRow(ipcRowOut)).toMatchObject({ ipcType: "FR-QA-25", fgId: "MSLSKLQ001A01" });

    const phase = {
      id: "PH-1", woId: "WO-1", phaseNo: 2, phaseName: "Main mix", materialCode: "RM-1001",
      materialName: "Aqua", theoreticalKg: 90, actualKg: 89.5, vessel: "Himix",
      homogenizerHz: 3000, temperatureC: 75, startedAt: "", endedAt: "", operator: "op", note: "",
    };
    const phaseT = TABLES.find((x) => x.name === "t_wo_bulk_phase")!;
    const phaseRowOut = phaseT.toRow(phase);
    expect(phaseRowOut).toMatchObject({ wo_id: "WO-1", phase_no: 2, theoretical_kg: 90, homogenizer_hz: 3000 });
    expect(phaseT.fromRow(phaseRowOut)).toMatchObject({ phaseNo: 2, materialCode: "RM-1001", temperatureC: 75 });

    const btip = {
      id: "BT-1", transferNo: "BTIP/XII/2026/001", woId: "WO-1", campaignNo: "C", fromVessel: "Himix",
      toHopper: "Hopper A", bulkCode: "B-1", qty: 100, uom: "Kg", transferredBy: "op", qaBy: "qa",
      transferredAt: "", status: "Draft", note: "",
    };
    const btipT = TABLES.find((x) => x.name === "t_btip_transfer")!;
    const btipRowOut = btipT.toRow(btip);
    expect(btipRowOut).toMatchObject({ transfer_no: "BTIP/XII/2026/001", from_vessel: "Himix", to_hopper: "Hopper A" });
    expect(btipT.fromRow(btipRowOut)).toMatchObject({ transferNo: "BTIP/XII/2026/001", status: "Draft" });

    const wop = {
      id: "WOP-1", woNo: "WOP/XII/2026/001", campaignNo: "C", soId: "SO-1", fgId: "MSLSKLQ001A01",
      bulkWoId: "WO-1", bulkCode: "B-1", status: "Done", theoreticalOutput: 1000, rejects: 10,
      actualYield: 980, outputUnit: "pcs", laborHours: 8, machineHours: 6, rendemenPct: 98,
      varianceRemark: "", startedAt: "", doneAt: "2026-12-07 15:00:00", note: "",
    };
    const wopT = TABLES.find((x) => x.name === "t_work_order_pack")!;
    const wopRowOut = wopT.toRow(wop);
    expect(wopRowOut).toMatchObject({ wo_no: "WOP/XII/2026/001", bulk_wo_id: "WO-1", rendemen_pct: 98 });
    expect(wopT.fromRow(wopRowOut)).toMatchObject({ bulkWoId: "WO-1", actualYield: 980, rendemenPct: 98 });

    const rel = {
      id: "REL-1", releaseNo: "REL/XII/2026/001", woPackId: "WOP-1", fgId: "MSLSKLQ001A01",
      campaignNo: "C", batchLot: "B-1", disposition: "Approved", qaCopy: "", qcCopy: "",
      signer: "qa@x", releasedAt: "2026-12-07 16:00:00", note: "",
    };
    const relT = TABLES.find((x) => x.name === "t_release")!;
    const relRowOut = relT.toRow(rel);
    expect(relRowOut).toMatchObject({ release_no: "REL/XII/2026/001", wo_pack_id: "WOP-1", disposition: "Approved" });
    expect(relT.fromRow(relRowOut)).toMatchObject({ woPackId: "WOP-1", disposition: "Approved" });
  });

  it("round-trips FG receipt, FG ledger, delivery order and line", () => {
    const fgr = {
      id: "FGR-1", receiptNo: "FGR/XII/2026/001", woPackId: "WOP-1", releaseId: "REL-1",
      fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", batchLot: "B-1", campaignNo: "C",
      qty: 980, qtyOnHand: 980, uom: "pcs", expiry: "", producedAt: "2026-12-07 15:00:00",
      receivedAt: "2026-12-07", receivedBy: "wh@x",
      backflush: [{ materialCode: "RM-1001", required: 90, dispensed: 60, issued: 30, toIssue: 30, uom: "gr", picks: [{ lotNo: "CIKC001", lotId: "LOT-1", qty: 30 }] }],
      note: "",
    };
    const fgrT = TABLES.find((x) => x.name === "t_fg_receipt")!;
    const fgrRowOut = fgrT.toRow(fgr);
    expect(fgrRowOut).toMatchObject({ receipt_no: "FGR/XII/2026/001", wo_pack_id: "WOP-1", expiry: null, received_at: "2026-12-07" });
    expect((fgrRowOut.backflush as unknown[]).length).toBe(1);
    expect(fgrT.fromRow(fgrRowOut)).toMatchObject({ releaseId: "REL-1", expiry: "", qtyOnHand: 980 });

    const fgt = {
      id: "FGT-1", txnType: "ISSUE", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01",
      fgReceiptId: "FGR-1", doId: "DO-1", qty: -40, uom: "pcs", refType: "SJ", refId: "DO-1",
      note: "", txnAt: "2026-12-07 17:00:00",
    };
    const fgtT = TABLES.find((x) => x.name === "t_fg_txn")!;
    const fgtRowOut = fgtT.toRow(fgt);
    expect(fgtRowOut).toMatchObject({ txn_type: "ISSUE", fg_receipt_id: "FGR-1", do_id: "DO-1", qty: -40 });
    expect(fgtT.fromRow(fgtRowOut)).toMatchObject({ txnType: "ISSUE", qty: -40, refType: "SJ" });

    const dor = {
      id: "DO-1", sjNo: "SJ/XII/2026/001", soId: "SO-1", customerId: "CUST-MSL", customerName: "Marieskinlian",
      fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", vehicle: "B 1234 CD", driver: "Budi",
      status: "Open", deliveredAt: "", note: "",
    };
    const doT = TABLES.find((x) => x.name === "t_delivery_order")!;
    const doRowOut = doT.toRow(dor);
    expect(doRowOut).toMatchObject({ sj_no: "SJ/XII/2026/001", customer_id: "CUST-MSL", driver: "Budi" });
    expect(doT.fromRow(doRowOut)).toMatchObject({ sjNo: "SJ/XII/2026/001", soId: "SO-1", status: "Open" });

    const dl = {
      id: "DL-1", doId: "DO-1", fgReceiptId: "FGR-1", batchLot: "B-1",
      kodeFg: "MSLSKLQ001A01", qty: 40, uom: "pcs", note: "",
    };
    const dlT = TABLES.find((x) => x.name === "t_delivery_line")!;
    const dlRowOut = dlT.toRow(dl);
    expect(dlRowOut).toMatchObject({ do_id: "DO-1", fg_receipt_id: "FGR-1", qty: 40 });
    expect(dlT.fromRow(dlRowOut)).toMatchObject({ doId: "DO-1", batchLot: "B-1" });
  });

  it("selects rows by key and maps every table for a full push", () => {
    const db = normalizeDb(seed());
    const picked = rowsForStore(db, "materials", ["RM-1001"]);
    expect(picked).toHaveLength(1);
    expect(picked[0]).toMatchObject({ code: "RM-1001", stock_qty: 850 });
    const all = allTableRows(db);
    expect(all.find((t) => t.table.name === "fg_master")!.rows).toHaveLength(db.fgs.length);
  });

  it("round-trips material sediaan, appearance and remark", () => {
    const t = TABLES.find((x) => x.name === "materials")!;
    const material = { ...seed().materials[0], sediaan: "Liquid", appearance: "White, Red", remark: "cool storage" };
    const row = t.toRow(material);
    expect(row).toMatchObject({ sediaan: "Liquid", appearance: "White, Red", remark: "cool storage" });
    expect(t.fromRow(row)).toMatchObject({ sediaan: "Liquid", appearance: "White, Red", remark: "cool storage" });
  });

  it("maps audit rows and the meta_kv payload", () => {
    const db = normalizeDb(seed());
    db.audit.unshift({ ts: "2026-12-07 10:00:00", user: "u@x", role: "QA", action: "X", entity: "E", detail: "d" });
    expect(auditInsertRows(db, 1)).toEqual([{ ts: "2026-12-07 10:00:00", user_name: "u@x", role: "QA", action: "X", entity: "E", detail: "d" }]);
    expect(metaValue(db)).toEqual({ key: "app", value: { seq: db.meta.seq, expWarnDays: db.meta.expWarnDays, company: db.meta.company } });
  });
});
