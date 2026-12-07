import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { fgReceiptHTML, suratJalanHTML } from "../../src/features/logistics/print";

describe("logistics prints", () => {
  it("renders the FG receipt with backflush columns and the Kartu Stock note", () => {
    const db = seed();
    db.fgReceipts.push({
      id: "FGR-1", receiptNo: "FGR/XII/2026/001", woPackId: "WOP-1", releaseId: "REL-1",
      fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01", batchLot: "TO01MR03TWB",
      campaignNo: "CMP-XII-2026-01", qty: 1000, qtyOnHand: 1000, uom: "pcs", expiry: "",
      producedAt: "2026-12-07 15:00:00", receivedAt: "2026-12-07", receivedBy: "wh@x",
      backflush: [
        {
          materialCode: "RM-1001", materialName: "Aqua (Demineralized Water)", section: "FORMULA",
          required: 90, dispensed: 60, toIssue: 30, uom: "gr", issued: 30, short: 0,
        },
      ],
      note: "",
    });
    const html = fgReceiptHTML("FGR/XII/2026/001", db);
    expect(html).toContain("FINISHED GOODS RECEIPT (FR-PR-02)");
    expect(html).toContain("RM-1001");
    expect(html).toContain("<td class='r'>90</td>");
    expect(html).toContain("<td class='r'>60</td>");
    expect(html).toContain("<td class='r'>30</td>");
    expect(html).toContain("Received into the Kartu Stock Barang Jadi");
    expect(fgReceiptHTML("FGR/UNKNOWN", db)).toBe("");
  });

  it("renders the Surat Jalan with pick rows, total and an escaped driver", () => {
    const db = seed();
    db.deliveryOrders.push({
      id: "DO-1", sjNo: "SJ/XII/2026/001", soId: "SO-1", customerId: "CUST-MSL",
      customerName: "Marieskinlian", fgId: "MSLSKLQ001A01", kodeFg: "MSLSKLQ001A01",
      vehicle: "B 1234 CD", driver: "<b>Budi</b>", status: "Open", deliveredAt: "", note: "",
    });
    db.deliveryLines.push(
      { id: "DL-1", doId: "DO-1", fgReceiptId: "FGR-1", batchLot: "B-FGR-1", kodeFg: "MSLSKLQ001A01", qty: 300, uom: "pcs", note: "" },
      { id: "DL-2", doId: "DO-1", fgReceiptId: "FGR-2", batchLot: "B-FGR-2", kodeFg: "MSLSKLQ001A01", qty: 100, uom: "pcs", note: "" },
    );
    const html = suratJalanHTML("SJ/XII/2026/001", db);
    expect(html).toContain("SURAT JALAN / DELIVERY ORDER");
    expect(html).toContain("B-FGR-1");
    expect(html).toContain("B-FGR-2");
    expect(html).toContain("400 pcs");
    expect(html).toContain("&lt;b&gt;Budi&lt;/b&gt;");
    expect(html).not.toContain("<b>Budi</b>");
    expect(suratJalanHTML("SJ/UNKNOWN", db)).toBe("");
  });
});
