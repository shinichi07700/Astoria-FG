import { describe, expect, it } from "vitest";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { bomPrintHTML, bomRows } from "../../src/features/bom/print";

describe("BOM print", () => {
  it("orders formula lines before packaging lines", () => {
    const db = normalizeDb(seed());
    const rows = bomRows(db.boms[0]);
    expect(rows[0].section).toBe("FORMULA");
    expect(rows[rows.length - 1].section).toBe("KEMAS");
    expect(rows).toHaveLength(db.boms[0].items.length);
  });

  it("renders the legacy controlled document header, sections and note", () => {
    const db = normalizeDb(seed());
    const html = bomPrintHTML(db.boms[0], db);
    expect(html).toContain("BILL OF MATERIAL REQUEST");
    expect(html).toContain("01/020/BoM/VII/2026");
    expect(html).toContain("Aqua (Demineralized Water)");
    expect(html).toContain("Marieskinlian Glowing Skin Toner 100 ml");
    expect(html).toContain("A. BULK / FORMULA MATERIALS - per batch");
    expect(html).toContain("B. KEMAS / PACKAGING MATERIALS - per 1 pcs finish good");
    expect(html).toContain("Dibuat oleh (RND)");
    expect(html).toContain("Complete material list");
  });
});
