import { describe, expect, it } from "vitest";
import { normalizeDb } from "../../src/lib/store/createStore";
import { seed } from "../../src/lib/store/seed";
import { bomPrintHTML, bomPrintRows } from "../../src/features/bom/print";

describe("BOM print", () => {
  it("orders formula lines before packaging lines", () => {
    const db = normalizeDb(seed());
    const rows = bomPrintRows(db.boms[0], db);
    expect(rows[0].item.section).toBe("FORMULA");
    expect(rows[rows.length - 1].item.section).toBe("KEMAS");
    expect(rows).toHaveLength(db.boms[0].items.length);
  });

  it("renders the controlled document header and material names", () => {
    const db = normalizeDb(seed());
    const html = bomPrintHTML(db.boms[0], db);
    expect(html).toContain("BILL OF MATERIAL");
    expect(html).toContain("01/020/BoM/VII/2026");
    expect(html).toContain("Aqua (Demineralized Water)");
    expect(html).toContain("Marieskinlian Glowing Skin Toner 100 ml");
    expect(html).toContain("sign-block");
  });
});
