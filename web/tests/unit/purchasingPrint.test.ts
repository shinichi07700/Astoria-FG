import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { purchaseOrderHTML } from "../../src/features/purchasing/print";
import type { PurchaseOrder } from "../../src/lib/store/types";

function po(over: Partial<PurchaseOrder>): PurchaseOrder {
  return {
    id: "PO-1", poNo: "PO/XII/2026/001", prId: "PR-1", supplier: "PT Kimia Jaya",
    supplierId: "SUP-1", materialCode: "RM-1001", materialName: "Aqua", qty: 979,
    receivedQty: 0, unitPrice: 2500, unit: "kg", leadDays: 7, eta: "2026-12-20",
    status: "Open", note: "", ...over,
  };
}

describe("purchase order print", () => {
  it("renders the FR-PP-14 document with line amounts and total", () => {
    const db = seed();
    db.meta.company = "PT ASTORIA PRIMA";
    db.purchaseOrders.push(
      po({ id: "PO-1", qty: 10, unitPrice: 2500 }),
      po({ id: "PO-2", materialCode: "RM-1009", materialName: "Parfum", qty: 2, unitPrice: 500, unit: "gr" }),
    );
    const html = purchaseOrderHTML("PO/XII/2026/001", db);
    expect(html).toContain("PURCHASE ORDER (FR-PP-14)");
    expect(html).toContain("PO/XII/2026/001");
    expect(html).toContain("PT Kimia Jaya");
    expect(html).toContain("25000");
    expect(html).toContain("26000");
  });

  it("escapes markup in the note and returns empty for an unknown PO", () => {
    const db = seed();
    db.purchaseOrders.push(po({ note: "<script>alert(1)</script>" }));
    const html = purchaseOrderHTML("PO/XII/2026/001", db);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(purchaseOrderHTML("PO/UNKNOWN", db)).toBe("");
  });
});
