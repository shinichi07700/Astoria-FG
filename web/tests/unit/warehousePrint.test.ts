import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/store/seed";
import { stagingPickHTML, stagingTagHTML } from "../../src/features/warehouse/print";
import type { Staging } from "../../src/lib/store/types";

function stg(over: Partial<Staging>): Staging {
  return {
    id: "STG-1", stagingNo: "STG/XII/2026/001", docType: "FR-PP-01", woId: "", campaignNo: "CAMP/XII/2026/001",
    fgId: "MSLSKLQ001A01", materialCode: "RM-1001", materialName: "Aqua", lotId: "LOT-1",
    lotNo: "CIKC001", qty: 100, uom: "gr", status: "Reserved", weighedBy: "", weighedAt: "", note: "", ...over,
  };
}

describe("warehouse prints", () => {
  it("renders the FR-PP-01 raw pick list and the FR-PP-04 packaging variant", () => {
    const db = seed();
    db.stagings.push(stg({}));
    const raw = stagingPickHTML("STG/XII/2026/001", db);
    expect(raw).toContain("RAW MATERIAL STAGING / PICK LIST (FR-PP-01)");
    expect(raw).toContain("CIKC001");
    expect(raw).toContain("MSLSKLQ001A01");

    const pack = stagingPickHTML("STG/XII/2026/001",
      { ...db, stagings: [stg({ docType: "FR-PP-04" })] });
    expect(pack).toContain("PACKAGING STAGING / PICK LIST (FR-PP-04)");
  });

  it("renders the FR-PP-10 identification tag and escapes material names", () => {
    const db = seed();
    const html = stagingTagHTML(stg({ materialName: "<b>Aqua</b>", status: "Dispensed", weighedBy: "wh@x" }), db);
    expect(html).toContain("WEIGHING IDENTIFICATION TAG (FR-PP-10)");
    expect(html).toContain("wh@x");
    expect(html).toContain("&lt;b&gt;Aqua&lt;/b&gt;");
    expect(html).not.toContain("<b>Aqua</b>");
    expect(stagingPickHTML("STG/UNKNOWN", db)).toBe("");
  });
});
