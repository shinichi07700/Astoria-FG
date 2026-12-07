import { describe, expect, it } from "vitest";
import { TABLES } from "../../src/lib/sync/tables";

const row = (name: string, rec: Record<string, unknown>) => {
  const table = TABLES.find((t) => t.name === name)!;
  const to = table.toRow(rec);
  return { table, to, back: table.fromRow(to) as Record<string, unknown> };
};

describe("demand sync tables", () => {
  it("maps a sales order round trip", () => {
    const { to, back } = row("t_sales_order", {
      id: "SO-1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
      kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0.1, orderQty: 1000, deliveryDate: "2026-10-01",
      status: "Draft", note: "rush", createdBy: "mkt@astoriaprima.co.id",
    });
    expect(to.no_so).toBe("SO/VII/2026/001");
    expect(to.delivery_date).toBe("2026-10-01");
    expect(back).toMatchObject({ id: "SO-1", noSo: "SO/VII/2026/001", orderQty: 1000, createdBy: "mkt@astoriaprima.co.id" });
  });

  it("carries supplier_id on PR lines", () => {
    const { to, back } = row("t_purchase_req", {
      id: "PR-1", reqNo: "PR/VII/2026/001", soId: "SO-1", fgId: "MSLSKLQ001A01",
      materialCode: "RM-1003", materialName: "Niacinamide", qty: 50, netQty: 30, unit: "gr",
      moq: 25, supplier: "Vendor", supplierId: "SUP-1", requiredBy: "2026-09-24", status: "Open",
    });
    expect(to.supplier_id).toBe("SUP-1");
    expect(back).toMatchObject({ supplierId: "SUP-1", netQty: 30, requiredBy: "2026-09-24" });
  });

  it("maps call-off and bulk WO rows", () => {
    const co = row("t_calloff", {
      id: "CO-1", callOffNo: "CO/VII/2026/001", soId: "SO-1", fgId: "F", customerId: "CUST-MSL",
      materialCode: "30200004", materialName: "Sticker", qty: 1030, unit: "pcs", requiredBy: "2026-09-21", status: "Open",
    });
    expect(co.to.call_off_no).toBe("CO/VII/2026/001");
    expect(co.back).toMatchObject({ callOffNo: "CO/VII/2026/001", customerId: "CUST-MSL", qty: 1030 });
    const wo = row("t_work_order_bulk", {
      id: "WO-1", woNo: "WO/VII/2026/001", campaignNo: "CAMP/VII/2026/001", soId: "SO-1",
      fgId: "F", bulkCode: "TO01MR03TWB", mixerId: "MX-HIMIX1000", batchSeq: 1, plannedKg: 103, status: "Planned",
    });
    expect(wo.to.campaign_no).toBe("CAMP/VII/2026/001");
    expect(wo.back).toMatchObject({ campaignNo: "CAMP/VII/2026/001", batchSeq: 1, plannedKg: 103 });
  });

  it("round-trips sims and requests through payload", () => {
    const sim = { id: "SIM-1", noSim: "SIM-0001", date: "2026-07-15", fgId: "F", fgKode: "K", fgName: "P", bomId: "B", noBom: "N", orderQty: 1000, lines: [], mrDocNo: "", prDocNo: "" };
    const s = row("sims", sim);
    expect(s.to.no_sim).toBe("SIM-0001");
    expect(s.back).toMatchObject({ id: "SIM-1", noSim: "SIM-0001", orderQty: 1000 });
    const req = { id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001", date: "2026-07-15", fgId: "F", fgKode: "K", fgName: "P", noBom: "N", orderQty: 1000, lines: [] };
    const r = row("requests", req);
    expect(r.to).toMatchObject({ type: "MR", no_doc: "MR/VII/2026/001" });
    expect(r.back).toMatchObject({ id: "MR-1", type: "MR", noDoc: "MR/VII/2026/001" });
  });
});
