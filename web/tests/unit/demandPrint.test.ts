import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { salesOrderHTML } from "../../src/features/so/print";

describe("sales order print", () => {
  it("renders the FR-MK-03 document with escaped values", () => {
    const db = seed();
    const html = salesOrderHTML({
      id: "SO-1", noSo: "SO/VII/2026/001", customerId: "CUST-MSL", fgId: "MSLSKLQ001A01",
      kodeBarang: "MSLSKLQ001A01", nettoPerUnit: 0, orderQty: 1000, deliveryDate: "2026-10-01",
      status: "Draft", note: "<script>alert(1)</script>", createdBy: "mkt@astoriaprima.co.id",
    }, db);
    expect(html).toContain("SALES ORDER (FR-MK-03)");
    expect(html).toContain("SO/VII/2026/001");
    expect(html).toContain("MSLSKLQ001A01");
    expect(html).toContain("Marieskinlian");
    expect(html).toContain("1000</b>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });
});
